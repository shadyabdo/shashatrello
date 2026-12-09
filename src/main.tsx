import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { loadTajawalFont } from "./tajawalFont";

// تحميل خط تجوال (مستضاف عبر imgBB) ثم تشغيل التطبيق
loadTajawalFont().finally(() => {
  ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
});
