import { FarmaciePage } from "@/components/FarmaciePage";

import { metadataPagina } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return metadataPagina({ pathname: "/farmacie-domenica", locale });
}

export default function Page() {
  return <FarmaciePage variante="domenica" />;
}
