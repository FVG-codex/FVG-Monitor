import { PrivacyPage } from "@/components/PrivacyPage";

import { metadataPagina } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return metadataPagina({ pathname: "/privacy", locale });
}

export default function Page() {
  return <PrivacyPage />;
}
