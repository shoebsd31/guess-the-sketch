import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

// Note: no <StrictMode> — its double-mount would open two Live Share connections in dev.
createRoot(document.getElementById("root")!).render(<App />);
