import React from "react";
import ReactDOM from "react-dom/client";
import { Providers } from "@/app/providers";
import { AppRouter } from "@/app/router";
import "@/styles/globals.css";
import "@/styles/workspace-redesign.css";
import "@/styles/workspace-ui.css";
import "@/styles/builder-identity.css";
import "@/styles/modern-workspace.css";
import "@/styles/page-system.css";
import "@/styles/palette.css";
import "@/styles/colorful.css";
import "@/styles/dialogs-look.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Providers>
      <AppRouter />
    </Providers>
  </React.StrictMode>,
);
