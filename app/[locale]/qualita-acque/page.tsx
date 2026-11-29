import { QualitaAcquePage } from "@/components/QualitaAcquePage";

import { metadataPagina } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return metadataPagina({ pathname: "/qualita-acque", locale });
}

export default function Page() {
  return <QualitaAcquePage />;
}
