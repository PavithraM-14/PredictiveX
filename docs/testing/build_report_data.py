"""Collects the raw test results into docs/testing/results/report_data.json for build_report.js."""
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

R = Path(__file__).resolve().parent / "results"

DESC = {
    "test_login_success_returns_jwt_and_user": "Valid credentials return a JWT access token and the user profile",
    "test_login_wrong_password": "A wrong password is rejected with 401",
    "test_protected_route_requires_token": "A protected route without a token returns 401",
    "test_me_and_profile_update": "A signed-in user can read and update their own profile",
    "test_password_is_hashed_in_db": "Passwords are stored as bcrypt hashes, never in plain text",
    "test_form_token_endpoint_for_swagger": "OAuth2 form login (Swagger 'Authorize') works",
    "test_rbac_engineer_cannot_manage_users": "An engineer is refused (403) on user management",
    "test_admin_user_management_and_validation": "Admin creates, edits and deletes users; invalid input is rejected",
    "test_cannot_delete_or_demote_last_admin": "The last administrator cannot be deleted or demoted",
    "test_loader_prepare_and_training_run_on_cmapss_format": "NASA C-MAPSS loader prepares data and a training run completes",
    "test_nasa_score_is_asymmetric": "NASA score penalises late predictions more than early ones",
    "test_missing_dataset_gives_actionable_error": "A missing dataset gives a clear, actionable error",
    "test_simulator_to_dashboard_over_mqtt": "Simulator -> MQTT broker -> API -> prediction -> dashboard WebSocket, end to end",
    "test_reading_payload_validation": "Sensor reading payload is validated (types, timestamp)",
    "test_ingest_stores_readings_and_marks_online": "Ingested readings are stored and the machine is marked Online",
    "test_unknown_machine_or_sensor_is_rejected_not_stored": "Readings for unknown machines or sensors are rejected and counted, not stored",
    "test_rest_ingestion_auth_and_validation": "REST ingestion needs the device key (401 otherwise) and rejects bad sensor types (422)",
    "test_frames_are_assembled_per_machine": "Readings are grouped into one analysis frame per sampling instant",
    "test_readings_history_endpoint_downsamples": "Readings history endpoint returns a downsampled series",
    "test_mqtt_message_parsing": "MQTT topic and payload messages are parsed; malformed ones are ignored",
    "test_one_deleted_sensor_does_not_lose_the_rest_of_the_batch": "A deleted sensor drops only its own readings, not the rest of the batch (regression for defect D2)",
    "test_machine_crud_lifecycle": "Machine create / read / update / delete, unique names, engineer access rules",
    "test_machine_validation": "Empty machine name and invalid status are rejected (422)",
    "test_sensor_crud_and_one_to_many": "One machine has many sensors; sensor CRUD and range rules",
    "test_scaling_roundtrip_and_normal_range_semantics": "Scaling readings to the normal range and back is lossless",
    "test_cleaner_removes_isolated_spike_but_accepts_persistent_shift": "Cleaner removes a one-off spike but keeps a real, persistent shift",
    "test_cleaner_forward_fills_missing_values": "Missing readings are forward-filled",
    "test_streaming_features_equal_batch_features": "Live (streaming) features equal the training (batch) features",
    "test_run_labels_are_consistent": "Run-to-failure labels (RUL, health) are consistent",
    "test_anomaly_model_separates_healthy_from_faulty": "Isolation Forest scores faulty data higher than healthy data",
    "test_rul_model_predicts_shrinking_rul": "RUL model predicts a shrinking RUL as degradation advances",
    "test_shap_explainer_points_at_the_faulty_sensor": "SHAP explanation points at the sensor that is actually faulty",
    "test_risk_engine_levels_and_overrides": "Risk engine maps scores to LOW / MEDIUM / HIGH / CRITICAL and applies overrides",
    "test_recommendations_are_rule_based_and_level_aware": "Recommended actions are rule-based and depend on the risk level",
    "test_alert_severity_thresholds_and_dedup_engine": "Alert severity thresholds and de-duplication work",
    "test_healthy_machine_stays_low_risk_without_alerts": "A healthy machine stays LOW risk and raises no alerts",
    "test_degradation_raises_risk_lowers_rul_explains_and_alerts": "Degradation raises risk, lowers RUL, produces SHAP factors and alerts",
    "test_acknowledge_and_work_order_flow": "Alert -> work order -> engineer starts and completes -> machine back in service",
    "test_assignment_creates_notification_and_read_state": "Assigning a work order notifies the engineer; read / read-all; notifications are private",
    "test_reassignment_moves_access_and_notifies_new_engineer": "Reassigning a work order moves machine access and notifies the new engineer",
    "test_work_order_validation_rules": "Invalid priority, unknown machine and non-engineer assignee are rejected",
    "test_engineer_cannot_touch_a_work_order_that_is_not_theirs": "An engineer cannot change another engineer's work order",
    "test_roi_report_is_admin_only_validated_and_honest": "Cost / ROI report: admin only, validated inputs, disclaimer, measured vs estimate",
    "test_engineer_dashboard_only_counts_machines_with_open_work_orders": "Engineer dashboard counts only machines with an open work order",
    "test_forged_tampered_and_expired_tokens_are_rejected": "Forged, tampered and expired JWTs are rejected (401)",
    "test_sql_injection_and_odd_logins_fail_cleanly": "SQL-injection style logins fail with 401 and the tables stay intact",
    "test_deactivated_user_cannot_log_in_or_use_old_token": "A deactivated user cannot log in and their old token stops working",
    "test_brute_force_lockout_after_repeated_failures": "Eight failed logins lock the username (429)",
    "test_script_in_machine_name_is_returned_as_inert_json_text": "A <script> in a machine name is returned as plain JSON text",
    "test_cors_allows_the_vercel_frontend_and_blocks_other_origins": "CORS allows the Vercel frontend and blocks other origins",
}

tests = []
root = ET.parse(R / "pytest.xml").getroot()
suite = root if root.tag == "testsuite" else root[0]
for tc in suite.iter("testcase"):
    mod = tc.get("classname").split(".")[-1].replace("test_", "")
    full = tc.get("name")
    fn = full.split("[")[0]
    param = full[full.index("[") + 1:-1] if "[" in full else ""
    if fn == "test_every_data_endpoint_requires_a_token":
        d = f"GET {param} without a token returns 401"
    elif fn == "test_admin_only_endpoints_reject_engineers":
        d = f"GET {param} as an engineer returns 403"
    else:
        d = DESC[fn]
    failed = tc.find("failure") is not None or tc.find("error") is not None
    tests.append({"module": mod, "name": fn + (f"[{param}]" if param else ""), "desc": d, "status": "FAIL" if failed else "PASS", "time": float(tc.get("time"))})

vitest = []
for line in (R / "vitest.log").read_text(encoding="utf-8", errors="ignore").splitlines():
    line = re.sub(r"\x1b\[[0-9;]*m", "", line)
    m = re.match(r"\s*✓ src/tests/(\S+?)\.test\.js\s*>\s*(.+?)\s*>\s*(.+)$", line)
    if m:
        vitest.append({"file": m.group(1) + ".test.js", "group": m.group(2), "name": m.group(3)})

live, sec = [], None
for line in (R / "e2e_roles.log").read_text(encoding="utf-8", errors="ignore").splitlines():
    if line.startswith("== "):
        sec = {"section": line.strip("= ").strip(), "checks": []}
        live.append(sec)
    m = re.match(r"\s*\[(PASS|FAIL)\] (.+)", line)
    if m and sec:
        sec["checks"].append({"name": m.group(2).strip(), "status": m.group(1)})

out = {
    "backend": tests, "frontend": vitest, "live": live,
    "ui": json.loads((R / "ui_e2e.json").read_text(encoding="utf-8")),
    "perf": json.loads((R / "perf.json").read_text(encoding="utf-8")),
    "perf_before": json.loads((R / "perf_before_fix.json").read_text(encoding="utf-8")),
    "ml": json.loads(Path("models/metrics.json").read_text(encoding="utf-8")),
    "bench": json.loads(Path("models_bench/metrics.json").read_text(encoding="utf-8")),
}
(R / "report_data.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
print({k: (len(v) if isinstance(v, list) else "ok") for k, v in out.items()})
