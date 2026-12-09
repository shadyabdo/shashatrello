import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { loadTajawalFont } from "./tajawalFont";

// تحميل خط تجوال وتشغيل التطبيق مباشرة
loadTajawalFont();
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
