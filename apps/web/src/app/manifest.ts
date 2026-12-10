import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vittkly · Central de Servicios",
    short_name: "Vittkly",
    description:
      "Gestión integral de operaciones de campo, cuadrillas, CRM, cotizaciones, agenda y facturación para empresas de servicios en Perú.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#0F1E2E",
    theme_color: "#22C4F0",
    orientation: "portrait-primary",
    lang: "es",
    icons: [
      {
        src: "/favicon-192px.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/app-icon-1024px.png",
        sizes: "1024x1024",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/app-icon-1024px.png",
        sizes: "1024x1024",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
