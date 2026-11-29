import { AcqueMarinoCostierePage } from "@/components/AcqueMarinoCostierePage";

import { metadataPagina } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return metadataPagina({ pathname: "/acque-marino-costiere", locale });
}

export default function Page() {
  return <AcqueMarinoCostierePage />;
}
