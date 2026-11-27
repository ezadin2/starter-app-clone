import { createFileRoute } from "@tanstack/react-router";
import { AgreementVerificationView } from "@/components/dash/AgreementVerificationView";
import { verifyAgreement } from "@/lib/agreement-verify.functions";

export const Route = createFileRoute("/agreements/$id")({
  loader: ({ params }) => verifyAgreement({ data: { id: params.id } }).catch(() => null),
  head: () => ({
    meta: [
      { title: "Verify rental agreement — FaydaRent" },
      { name: "description", content: "Check that a FaydaRent rental agreement is genuine and see its current status." },
      { property: "og:title", content: "Verify rental agreement — FaydaRent" },
      { property: "og:description", content: "Scan-to-verify page for FaydaRent rental agreements." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const a = Route.useLoaderData();
  return <AgreementVerificationView agreement={a} />;
}
