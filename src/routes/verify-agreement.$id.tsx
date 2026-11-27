import { createFileRoute } from "@tanstack/react-router";
import { AgreementVerificationView } from "@/components/dash/AgreementVerificationView";
import { verifyAgreement } from "@/lib/agreement-verify.functions";

export const Route = createFileRoute("/verify-agreement/$id")({
  loader: ({ params }) => verifyAgreement({ data: { id: params.id } }).catch(() => null),
  head: () => ({
    meta: [
      { title: "Verify Rental Agreement — FaydaRent" },
      { name: "description", content: "Public QR verification page for FaydaRent rental agreements." },
      { property: "og:title", content: "Verify Rental Agreement — FaydaRent" },
      { property: "og:description", content: "Scan-to-verify page confirming authentic FaydaRent rental agreements." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VerifyAgreementPage,
});

function VerifyAgreementPage() {
  const agreement = Route.useLoaderData();
  return <AgreementVerificationView agreement={agreement} />;
}