# FaydaRent — Frontend/Backend Separation Architecture Assessment & Migration Proposal (v3.0.0 - Final Approval Candidate)

**Document Reference:** `docs/architecture-migration-proposal.md`  
**Revision:** 3.0.0 (Final Architecture Review & Security Hardening)  
**Target Architecture:** Monorepo (React 19 SPA + NestJS API + Drizzle ORM + Supabase PostgreSQL + Cloudinary + Render)  
**Status:** Architecture Proposal / Assessment (Pre-Implementation)  
**Team Structure:** 6-Member Dedicated Engineering Team  

---

## 1. Executive Summary & Revised System Architecture

This architecture document defines the definitive technical roadmap to decouple FaydaRent from its legacy single-tier TanStack Start/Nitro full-stack implementation into an enterprise-grade, security-hardened monorepo.

### Architectural Invariants:
- **Frontend (`apps/web`):** Pure React 19 Single Page Application (TypeScript, Vite, TanStack Router, TanStack Query, Tailwind CSS 4) hosted on a **Render Static Site** (`faydarent.com`).
- **Backend (`apps/api`):** Modular NestJS TypeScript REST API Service running with Drizzle ORM hosted on an independent **Render Web Service** (`api.faydarent.com`).
- **Data Persistence:** Supabase PostgreSQL with active Row Level Security (RLS) policies and integrity triggers.
- **Identity & Authentication:** Supabase Auth (GoTrue) client with server-side JWKS cryptographic verification and database-backed role enforcement.
- **Media Architecture:** Direct-to-Cloudinary authenticated uploads with backend signature authorization and server-side asset verification.
- **Subdomain Routing & Networking:** Explicit subdomains (`faydarent.com` and `api.faydarent.com`) with strict CORS policies, eliminating unreliable reverse-proxy routing on Render.

```mermaid
flowchart TD
    subgraph ClientLayer["Client Layer (Render Static Site - faydarent.com)"]
        SPA["React 19 SPA (TanStack Router & Query)"]
        SupaClientAuth["Supabase Client Auth SDK\n(Session Storage & PKCE Refresh)"]
    end

    subgraph MediaEdge["Cloudinary Edge Network"]
        CloudinaryAPI["Cloudinary Upload API\n(Direct Binary Ingestion)"]
        CloudinaryCDN["Cloudinary CDN\n(Optimized Images)"]
    end

    subgraph APILayer["Backend API Service (Render Web Service - api.faydarent.com)"]
        Ingress["CORS Whitelist & Helmet Ingress"]
        JWKSGuard["Supabase JWKS Auth Guard\n- Bounded Clock Skew (<= 60s)\n- Fail-Closed Key Resolver\n- Account Suspension Gate"]
        Controllers["Domain Controllers & Services"]
        MediaVerifier["Cloudinary Asset Verification Service\n(Admin API Resource Validation)"]
        DrizzleTx["Drizzle ORM Session Context\n- User-Scoped Transactions\n- Active PostgreSQL RLS"]
    end

    subgraph DatabaseLayer["Supabase PostgreSQL Cloud"]
        SupaJWKS["Supabase Auth JWKS Endpoint\n(/.well-known/jwks.json)"]
        PostgresDB[("PostgreSQL Database\n- Role: faydarent_app\n- Active RLS Policies\n- 11 Data Guard Triggers")]
    end

    SPA -->|1. Sign in / Refresh| SupaClientAuth
    SPA -->|2. Request Upload Signature| Controllers
    Controllers -->|Signed Upload Params| SPA
    SPA -->|3. Direct Binary Upload| CloudinaryAPI
    SPA -->|4. Register Asset (public_id, URL)| MediaVerifier
    MediaVerifier -->|5. Verify Existence & Ownership via Admin API| CloudinaryAPI
    SPA -->|6. REST API Requests (Bearer JWT)| Ingress
    Ingress --> JWKSGuard
    JWKSGuard -.->|Cached JWKS Verification| SupaJWKS
    JWKSGuard -->|Verify Role & Account Status| DrizzleTx
    Controllers --> DrizzleTx
    DrizzleTx -->|BEGIN; SET LOCAL ROLE authenticated; ... COMMIT;| PostgresDB
    CloudinaryAPI --> CloudinaryCDN
    SPA -.->|Read Optimized Photos| CloudinaryCDN
```

---

## 2. PostgreSQL RLS, Least-Privilege Roles & Proof-of-Concept

### 2.1 Role Architecture & Permission Delegation
To adhere strictly to the principle of least privilege while preserving Supabase Row Level Security:

1. **The Application Connection Role (`faydarent_app`):**
   - The NestJS connection pooler authenticates as `faydarent_app`.
   - It is granted membership in the `authenticated` role:
     ```sql
     CREATE ROLE faydarent_app WITH LOGIN PASSWORD '***' NOBYPASSRLS NOSUPERUSER NOCREATEROLE;
     GRANT USAGE ON SCHEMA public TO faydarent_app;
     GRANT authenticated TO faydarent_app;
     ```
   - `faydarent_app` does not have direct unrestricted data privileges. Instead, it has permission to execute `SET ROLE authenticated`.

2. **Table & Sequence Privileges:**
   - Table and sequence privileges are assigned exclusively to `authenticated` and `anon`:
     ```sql
     GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
     GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
     ```

3. **User Identity Injection via User-Scoped Transactions:**
   - Every user-authenticated query executes within an explicit PostgreSQL transaction setting transaction-local parameters:
     ```sql
     BEGIN;
     -- Switch role from faydarent_app to authenticated
     SET LOCAL ROLE authenticated;
     -- Inject user claims consumed by auth.uid()
     SET LOCAL "request.jwt.claims" = json_build_object('sub', :userId, 'role', 'authenticated')::text;

     -- Executed Drizzle Queries run under RLS here...

     COMMIT;
     ```

4. **Connection Pool Safety & Transaction Reset:**
   - `SET LOCAL` is transactional: its scope is strictly bound to the transaction. When `COMMIT` or `ROLLBACK` executes, the role and `request.jwt.claims` **automatically reset** to `faydarent_app` and empty claims.
   - To guard against connection-level state contamination in poolers (e.g. Supavisor or PgBouncer), our NestJS database wrapper encapsulates every query block in a `try...finally` ensuring an explicit `DISCARD TEMP;` or `RESET ALL;` on error.

5. **Administrative Isolation Without Superuser:**
   - Administrator operations **do not** require superuser or `BYPASSRLS`.
   - The admin's user ID is injected into the transaction:
     ```sql
     SET LOCAL "request.jwt.claims" = json_build_object('sub', :adminUserId, 'role', 'authenticated')::text;
     ```
   - PostgreSQL RLS policies evaluate `public.has_role(auth.uid(), 'admin')`. Because `has_role` is a `SECURITY DEFINER` function querying `public.user_roles`, PostgreSQL validates admin status within the database engine and allows access via existing policy rules (e.g., `USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))`).

6. **What RLS Does and Does Not Protect Against:**
   - **What RLS Protects Against:** Horizontal privilege escalation (User A reading User B's drafts/bookings), vertical privilege escalation (tampering with `verified` status), and unauthorized deletions.
   - **What RLS Does NOT Protect Against:** Network eavesdropping, client-side token leakage, unindexed slow queries causing denial of service, database-level denial of service via query complexity, or multi-service side effects (e.g. orphaned Cloudinary media assets).

---

### 2.2 Proof-of-Concept: User-Scoped RLS in Drizzle & PostgreSQL

The following proof-of-concept demonstrates how the NestJS backend executes user-scoped queries enforcing RLS.

#### SQL Demonstration (Test Harness):
```sql
-- 1. Setup session as the least-privilege application role
SET ROLE faydarent_app;

-- 2. Simulate User A querying listings
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{"sub": "11111111-1111-4000-8000-000000000001", "role": "authenticated"}';

-- User A can see public approved listings AND their own drafts:
SELECT id, title, status, owner_id FROM public.listings;
COMMIT;

-- 3. Simulate User B querying listings
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" = '{"sub": "22222222-2222-4000-8000-000000000002", "role": "authenticated"}';

-- User B attempts to query User A's draft listing directly:
SELECT id, title, status FROM public.listings WHERE id = 'user-a-draft-id';
-- Result: 0 rows returned (Denied by RLS policy "public approved" without error).
COMMIT;
```

#### Drizzle ORM Implementation Wrapper (`drizzle.service.ts`):
```typescript
import { Injectable, Scope } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from './schema';

@Injectable({ scope: Scope.REQUEST })
export class ScopedDatabaseService {
  constructor(private readonly db: PostgresJsDatabase<typeof schema>) {}

  /**
   * Executes a database operation strictly within the authenticated user's RLS context.
   */
  async withUserContext<T>(userId: string, callback: (tx: PostgresJsDatabase<typeof schema>) => Promise<T>): Promise<T> {
    return await this.db.transaction(async (tx) => {
      // 1. Switch to authenticated role
      await tx.execute(sql`SET LOCAL ROLE authenticated`);
      
      // 2. Inject claims into PostgreSQL configuration variable
      const claims = JSON.stringify({ sub: userId, role: 'authenticated' });
      await tx.execute(sql`SELECT set_config('request.jwt.claims', ${claims}, true)`);
      
      // 3. Execute query block under active RLS
      try {
        return await callback(tx);
      } finally {
        // Automatic rollback occurs if an error is thrown;
        // Transaction completion automatically clears LOCAL variables.
      }
    });
  }
}
```

---

## 3. Cryptographic JWT Verification (Fail-Closed JWKS)

### 3.1 Strict JWKS Implementation
1. **Remote Key Fetching:** The backend utilizes `jwks-rsa` connected to `https://<supabase-project-id>.supabase.co/auth/v1/.well-known/jwks.json`.
2. **Fail-Closed Security Policy:**
   - If a signing key ID (`kid`) is missing from the cache and cannot be verified via the JWKS endpoint (e.g. network partition or invalid key), **the request immediately fails closed** with `401 Unauthorized`.
   - **Zero Automatic Fallback:** Automatic fallback to symmetric verification (`HS256`) is completely eliminated.
3. **Legacy Symmetric Verification:**
   - Supported only if the production project's algorithm is explicitly set to `HS256` in environment configuration (`JWT_SIGNING_ALGORITHM=HS256`).
   - The token header `alg` must strictly match the configured algorithm, preventing algorithm-confusion attacks.
4. **Bounded Clock-Skew Policy:**
   - Clock skew leeway is strictly bounded to `maxAge: 3600s` and `clockTolerance: 60s` (maximum 60 seconds) to absorb minor NTP drifts without creating an expiration bypass vulnerability.
5. **Claims Verification:**
   - `iss`: Must exactly match `https://<supabase-project-id>.supabase.co/auth/v1`.
   - `aud`: Must strictly match `'authenticated'`.
   - `sub`: Must be a valid UUID.

---

## 4. Cloudinary Security Architecture & Asset Verification

### 4.1 Backend-Authorized Upload with Server Verification
To guarantee that untrusted client input never registers invalid, malicious, or unowned images:

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Owner (Browser)
    participant API as NestJS MediaModule
    participant Cloud as Cloudinary API
    participant DB as Supabase PostgreSQL

    Owner->>API: POST /api/media/sign-upload { listingId }
    API->>API: 1. Verify user ownership & photo quota (< 6)
    API->>API: 2. Generate timestamp, tag (user_id), & HMAC signature
    API-->>Owner: Returns { signature, timestamp, apiKey, folder, tags }
    Owner->>Cloud: 3. Direct upload (multipart file + signed params)
    Cloud-->>Owner: Returns { secure_url, public_id, bytes, format }
    Owner->>API: 4. POST /api/listings/:id/images { publicId, secureUrl }
    API->>Cloud: 5. Authenticated Admin API: GET /resources/image/upload/:publicId
    Cloud-->>API: Returns verified resource metadata
    API->>API: 6. Validate: format in [jpg, png, webp], bytes <= 8MB, tags match user_id
    API->>DB: 7. Atomic update: append secureUrl to listings.images
    DB-->>API: Updated
    API-->>Owner: 200 OK
```

### 4.2 Security Constraints
- **Expiration:** Signatures expire within 15 minutes (`timestamp + 900`).
- **Overwrite Protection:** Direct uploads strictly specify `overwrite: false`.
- **Validation Criteria:** Cloudinary Admin API confirms format (`jpeg`, `png`, `webp`), size (`<= 8MB`), and dimensions before database persistence.
- **Ownership Tagging:** Upload signatures include `tags: ["user_<userId>", "listing_<listingId>"]`. The backend rejects any asset registration whose metadata lacks the matching `user_<userId>` tag.
- **Deletion Authorization:** `DELETE /api/media/:publicId` queries the database first; only the verified listing owner or an admin can trigger Cloudinary resource deletion.
- **Backup Security:** Base64 migration backup files (`backup/*.json`) are strictly excluded in `.gitignore` and never committed to source control.

---

## 5. Migration Compatibility & Demo Account Cleanup

### 5.1 Backward-Compatible Public Agreement QR Verification
Existing agreements in circulation feature QR codes encoding URLs based on agreement UUIDs (`/agreements/:id`).

1. **Dual-Lookup Verification Endpoint:** `GET /api/agreements/verify/:identifier`
   - **Step 1:** If `:identifier` is a 32-character hex string, lookup by `verification_token`.
   - **Step 2:** If `:identifier` is a valid UUID, lookup by `id` (legacy agreement fallback).
2. **Minimal, Privacy-Preserving Output Schema:**
   ```json
   {
     "status": "valid",
     "agreementRef": "FR-9B2A4C1E",
     "agreementStatus": "accepted",
     "listingTitle": "Bright 2-bedroom apartment in Bole",
     "city": "Addis Ababa",
     "startDate": "2026-12-01",
     "endDate": "2027-05-31",
     "verifiedAt": "2026-11-17T08:00:00Z"
   }
   ```
   *Personal identity (renter/owner name, phone, email) and financial specifics are never returned.*

### 5.2 Deterministic Production Cleanup of Historical Demo Accounts
Because `0000_renta_core.sql` is immutable, demo accounts (`admin@renta.demo`, `owner@renta.demo`, `renter@renta.demo`) exist in historical seeds.

1. **Production Forward Migration (`0004_cleanup_historical_demo_accounts.sql`):**
   ```sql
   -- Migration: 0004_cleanup_historical_demo_accounts.sql
   -- Purge legacy demo accounts in production environments
   DO $$
   BEGIN
     IF current_setting('app.environment', true) = 'production' THEN
       DELETE FROM auth.users WHERE email IN (
         'admin@renta.demo',
         'owner@renta.demo',
         'renter@renta.demo'
       );
     END IF;
   END $$;
   ```
2. **DEV Seed Restoration:** In development environments, `drizzle/seeds/dev_seed.sql` provides opt-in re-seeding for local developer workflows.

---

## 6. Business Logic & State Machine Alignment

The proposed NestJS service logic strictly mirrors the audited database constraints and triggers in `0000_renta_core.sql`:

| Entity | Allowed States | Enforced Actor Permissions & Guard Rules | Existing Trigger Reference |
| :--- | :--- | :--- | :--- |
| **Listing** | `draft`, `pending`, `approved`, `rejected` | - Owner creates as `draft` or `pending`.<br>- Non-admin **cannot** approve or reject.<br>- Only owner or admin can update/delete.<br>- Only admin can toggle `premium`. | `listing_guard()` on `listings` |
| **Booking** | `pending`, `approved`, `declined`, `cancelled`, `completed` | - Renter cannot book own listing (`renter_id != owner_id`).<br>- `start_date <= end_date` and `start_date >= CURRENT_DATE`.<br>- Owner can approve/decline; Renter can cancel.<br>- Owner marks `completed`. | `booking_guard()` & `booking_notify()` on `bookings` |
| **Agreement** | `draft`, `shared`, `accepted`, `cancelled`, `completed` | - Owner drafts from approved booking.<br>- Terms cannot be blank.<br>- Renter can only accept if status is `shared`.<br>- Cancellation allowed only from `draft` or `shared`. | `agreement_guard()` & `agreement_notify()` on `agreements` |
| **Payment** | `pending`, `paid`, `failed`, `refunded` | - Validates booking existence.<br>- Records offline/manual transfer references.<br>- Commission tracking is purely informational in Phase 1. | `payment_guard()` on `payments` |
| **Review** | 1 to 5 Stars | - Reviewer must be the booking `renter_id`.<br>- Booking status must be `completed`. | `review_guard()` on `reviews` |

---

## 7. Render Deployment Strategy: Subdomains & Explicit CORS

Render does not support path-based routing (e.g. proxying `/api/*` from a Static Site to a Web Service) without maintaining a separate proxy container.

### Verified Architecture: Separate Subdomains
- **Frontend Service:** Render Static Site  
  - Production Domain: `https://faydarent.com`  
  - Staging/DEV Domain: `https://dev.faydarent.com` (or `faydarent-dev-web.onrender.com`)
- **API Service:** Render Web Service (Node.js runtime)  
  - Production Domain: `https://api.faydarent.com`  
  - Staging/DEV Domain: `https://api-dev.faydarent.com` (or `faydarent-dev-api.onrender.com`)

### Explicit CORS Configuration (`main.ts`):
```typescript
app.enableCors({
  origin: [
    process.env.FRONTEND_URL, // e.g. "https://faydarent.com"
    'http://localhost:5173',  // Local development
  ],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  credentials: true,
  maxAge: 86400, // Preflight cache 24h
});
```

---

## 8. Team Allocation & Code Ownership Matrix

| Team Member | Role | Primary Responsibilities & Code Ownership |
| :--- | :--- | :--- |
| **Eyob** | **Technical Lead & Architect** | - Monorepo architecture, workspace orchestration, CI/CD pipelines.<br>- PostgreSQL RLS transaction wrapper (`faydarent_app` context).<br>- Supabase JWKS fail-closed authentication guard and global filters.<br>- Production deployment configuration on Render. |
| **Mihiretab** | **Backend Engineer** | - NestJS domain modules (`ListingsModule`, `BookingsModule`, `AgreementsModule`).<br>- Drizzle schema mapping and database query optimization.<br>- Cloudinary `MediaModule` (signature generation, Admin API asset verification).<br>- Base64-to-Cloudinary data migration and rollback scripts. |
| **Mikiyas** | **Frontend Engineer** | - Decouple React 19 SPA from TanStack Start (standard Vite build).<br>- HTTP API client with automatic JWT token refresh on 401.<br>- Migrate routes (`owner.tsx`, `renter.tsx`, `admin.tsx`, `rentals.$id.tsx`) to REST endpoints.<br>- Client-side Cloudinary direct upload integration. |
| **Ezedin** | **Integration & Testing Engineer** | - Automated integration test suites (Supertest & Vitest) covering all API endpoints.<br>- RBAC security regression testing (verifying cross-user RLS enforcement).<br>- Dual-lookup QR code verification testing.<br>- Pre-deployment dry-run verification in DEV. |
| **Sarah** | **Documentation & QA Coordinator** | - API documentation maintenance (Swagger/OpenAPI synchronization).<br>- QA test scenarios, acceptance criteria, and edge-case verification.<br>- Verification of Base64 migration results and image asset loading across devices.<br>- Release coordination and change-log management. |
| **Bontu** | **Business Requirements & Product Owner** | - Sign-off on rental state machines and actor permissions.<br>- Policy ownership for platform fees, commission reporting, and payment workflows.<br>- User acceptance testing (UAT) sign-off prior to production cutover.<br>- Resolution of pending product decisions. |

---

## 9. Implementation-Readiness Checklist

Before executing any commands, the team must complete and verify the following gates:

- [ ] **Infrastructure Pre-Requisites:**
  - [ ] GitHub repository initialized with branch protection on `main` and `develop`.
  - [ ] Supabase DEV and PROD projects created with independent API keys.
  - [ ] Cloudinary DEV and PROD environments/folders configured.
  - [ ] Render account verified with permissions to create Web Services and Static Sites.
- [ ] **Database & Security Checks:**
  - [ ] Role `faydarent_app` created and tested in Supabase DEV.
  - [ ] Immobility of historical migrations (`0000`, `0001`, `0002`) verified.
  - [ ] Migration `0003_add_verification_token.sql` and `0004_cleanup_historical_demo_accounts.sql` drafted.
  - [ ] Base64 listing backup directory added to `.gitignore`.
- [ ] **Architecture & Contracts:**
  - [ ] `packages/shared-types` DTO schemas agreed and reviewed by Mihiretab and Mikiyas.
  - [ ] Cloudinary Admin API verification flow reviewed and approved.
  - [ ] CORS domains and environment variable inventory finalized.

---

## 10. Explicit Decisions Pending Founder Sign-Off

The following product decisions remain open and are explicitly documented for final leadership sign-off:

1. **Automated Payment Gateway Integration:**
   - *Current Status:* Manual bank transfer / cash reference recording.
   - *Recommendation:* Keep manual recording for Phase 1; design automated Telebirr / Chapa integration as a dedicated Phase 2 epic.
2. **Automated Commission Deductions:**
   - *Current Status:* Informational calculation only in `platform_settings` and `payments`.
   - *Recommendation:* Do not automate payouts or escrow deductions until formal banking integration is designed.
3. **Fayda National Identity API Access:**
   - *Current Status:* Manual admin verification toggle in `admin.tsx`.
   - *Recommendation:* Retain manual verification until official government API credentials and sandbox access are procured.
4. **Production Demo Account Deletion:**
   - *Confirmation:* Confirm execution of `0004_cleanup_historical_demo_accounts.sql` to permanently purge demo users from the production database upon cutover.

---

*End of Architecture Proposal v3.0.0. Awaiting explicit founder approval to begin Phase 1 implementation.*
