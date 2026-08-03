import React from "react";
import { money } from "../utils/format.js";

export function Bar({ label, value, max }) {
  const width = Math.max(4, Math.min(100, (value / max) * 100));
  return (
    <div className="bar-row">
      <div>
        <span>{label}</span>
        <strong>{money(value)}</strong>
      </div>
      <div className="bar-track"><div style={{ width: `${width}%` }} /></div>
    </div>
  );
}
