import { getTranslations } from "next-intl/server";
import { InArrivoPage } from "@/components/InArrivoPage";

import { metadataPagina } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return metadataPagina({ pathname: "/acque-sotterranee", locale });
}

export default async function Page() {
  const tQualitaAcque = await getTranslations("qualitaAcque");
  const tPages = await getTranslations("inArrivoPages");
  return (
    <InArrivoPage titolo={tPages("acqueSotterranee")} backHref="/qualita-acque" backLabel={tQualitaAcque("titolo")} />
  );
}
