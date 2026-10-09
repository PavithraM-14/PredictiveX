/** REST (PredictionOut) and WebSocket (prediction event) payloads differ slightly; the UI uses this one shape. */
export function normalizePrediction(p) {
  if (!p) return null
  const band = p.snapshot?.rul_band_hours || []
  return {
    prediction_id: p.prediction_id ?? null,
    timestamp: p.timestamp,
    risk_level: p.risk_level,
    risk_score: p.risk_score,
    anomaly_score: p.anomaly_score,
    anomaly_severity: p.anomaly_severity,
    is_anomaly: p.is_anomaly,
    rul_hours: p.rul_hours,
    rul_at_cap: p.rul_at_cap,
    rul_low: p.rul_low_hours ?? band[0] ?? null,
    rul_high: p.rul_high_hours ?? band[1] ?? null,
    rul_confidence: p.rul_confidence,
    recommended_action: p.recommended_action,
    factors: p.factors || [],
    values: p.values || p.snapshot?.values || {},
    z: p.z || p.snapshot?.z || {},
  }
}
