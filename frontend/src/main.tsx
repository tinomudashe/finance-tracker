import React from "react";
import ReactDOM from "react-dom/client";
import "@flaticon/flaticon-uicons/css/regular/rounded.css";
import "@flaticon/flaticon-uicons/css/solid/rounded.css";
import App from "./App";
import { FinanceTraceClerkProvider } from "./components/ClerkPortal";
import "./styles/index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <FinanceTraceClerkProvider>
      <App />
    </FinanceTraceClerkProvider>
  </React.StrictMode>
);
