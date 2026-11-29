"use client";

import { useEffect } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from "react-leaflet";
import { useTranslations } from "next-intl";
import "leaflet/dist/leaflet.css";
import { intlLocale } from "@/lib/intlLocale";
import {
  type PuntoAcquaMarina,
  PARAMETRI_STANDARD,
  ultimaVisitaFerma,
} from "@/lib/acquemarino";

// Stesso pattern di ricentraggio imperativo di ClinicheMap.tsx/
// DentistiMap.tsx/VeterinariMap.tsx — vedi quei commenti per il perché
// (react-leaflet 4.2.1 applica center/zoom solo al primo montaggio).
function RicentraMappa({ centro, zoom }: { centro: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(centro, zoom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, centro[0], centro[1], zoom]);
  return null;
}

function formattaData(iso: string, locale: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric" });
}

// Colore per `matrice` — nessun livello di urgenza/apertura qui (non è
// una struttura con orari come Cliniche/Farmacie), solo le 2 categorie
// del dataset: marino costiere (blu, come il mare aperto) e transizione
// (verde-teal, come le lagune/foci). Stesso principio già seguito per
// Piste Ciclabili (un colore per fonte, dalla palette esistente).
const COLORE_MATRICE: Record<string, string> = {
  marino_costiere: "#4A90D9",
  transizione: "#5FB3A3",
};

export function AcqueMarinoCostiereMap({
  punti,
  centro,
  zoom = 11,
  locale,
}: {
  punti: PuntoAcquaMarina[];
  centro: [number, number];
  zoom?: number;
  locale: string;
}) {
  const t = useTranslations("acqueMarino");
  const tChrome = useTranslations("chrome");

  if (punti.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center p-4 bg-panel-alt">
        <p className="text-ink-faint text-sm font-mono text-center">{tChrome("datiNonDisponibili")}</p>
      </div>
    );
  }

  return (
    <MapContainer center={centro} zoom={zoom} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false}>
      <RicentraMappa centro={centro} zoom={zoom} />
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      />
      {punti.map((p) => (
        <CircleMarker
          key={p.id}
          center={[p.lat, p.lon]}
          radius={6}
          pathOptions={{
            color: COLORE_MATRICE[p.matrice],
            fillColor: COLORE_MATRICE[p.matrice],
            fillOpacity: 0.7,
          }}
        >
          <Popup>
            <strong>{p.corpoIdrico}</strong>
            <br />
            {p.comune} · {t(`matrice.${p.matrice}`)}
            <br />
            {t("ultimaVisita")} {formattaData(p.ultimaVisitaGenerale, locale)}
            {ultimaVisitaFerma(p.ultimaVisitaGenerale) && (
              <>
                {" "}
                <span style={{ color: "#B5533C" }}>({t("fermaDaTempo")})</span>
              </>
            )}
            {p.parametri.length === 0 ? (
              <>
                <br />
                {t("nessunDatoStandard")}
              </>
            ) : (
              <table style={{ marginTop: 6, fontSize: 11 }}>
                <tbody>
                  {PARAMETRI_STANDARD.map((chiave) => {
                    const v = p.parametri.find((x) => x.chiave === chiave);
                    if (!v) return null;
                    return (
                      <tr key={chiave}>
                        <td style={{ paddingRight: 6 }}>{t(`parametri.${chiave}`)}</td>
                        <td>
                          {v.valore} {v.unitaMisura}
                        </td>
                        <td style={{ paddingLeft: 6, color: "#8a8a8a" }}>{formattaData(v.data, locale)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
