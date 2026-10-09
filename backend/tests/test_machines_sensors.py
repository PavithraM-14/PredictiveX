def test_machine_crud_lifecycle(client, admin_headers, engineer_headers, give_work_order):
    payload = {"machine_name": "T-Pump A", "machine_type": "Pump", "location": "Lab", "installation_date": "2024-01-15",
               "sensor_types": ["temperature", "vibration"]}
    r = client.post("/machines", headers=admin_headers, json=payload)
    assert r.status_code == 201, r.text
    m = r.json()
    mid = m["machine_id"]
    assert m["sensor_count"] == 2 and m["status"] == "active"

    assert client.post("/machines", headers=admin_headers, json=payload).status_code == 409  # unique name

    # an engineer sees a machine only while they have an open work order on it, and can never write
    assert client.get(f"/machines/{mid}", headers=engineer_headers).status_code == 403
    assert all(x["machine_id"] != mid for x in client.get("/machines", headers=engineer_headers).json())
    give_work_order(mid)
    assert client.get(f"/machines/{mid}", headers=engineer_headers).status_code == 200
    assert client.post("/machines", headers=engineer_headers, json={**payload, "machine_name": "X"}).status_code == 403
    assert client.delete(f"/machines/{mid}", headers=engineer_headers).status_code == 403

    r = client.put(f"/machines/{mid}", headers=admin_headers, json={"location": "Plant Z", "status": "maintenance"})
    assert r.status_code == 200 and r.json()["location"] == "Plant Z" and r.json()["status"] == "maintenance"

    assert any(x["machine_id"] == mid for x in client.get("/machines", headers=engineer_headers).json())
    assert client.get("/machines/999999", headers=admin_headers).status_code == 404

    assert client.delete(f"/machines/{mid}", headers=admin_headers).status_code == 204
    assert client.get(f"/machines/{mid}", headers=admin_headers).status_code == 404


def test_machine_validation(client, admin_headers):
    assert client.post("/machines", headers=admin_headers, json={"machine_name": "", "machine_type": "P"}).status_code == 422
    r = client.post("/machines", headers=admin_headers, json={"machine_name": "Bad", "machine_type": "P", "status": "exploded"})
    assert r.status_code == 422


def test_sensor_crud_and_one_to_many(client, admin_headers, engineer_headers, give_work_order):
    mid = client.post("/machines", headers=admin_headers, json={"machine_name": "T-Motor B", "machine_type": "Motor"}).json()["machine_id"]

    r = client.post("/sensors", headers=admin_headers, json={"machine_id": mid, "sensor_type": "vibration"})
    assert r.status_code == 201, r.text
    s = r.json()
    assert s["unit"] == "mm/s" and s["normal_min"] < s["normal_max"]  # defaults applied

    # a second sensor of the same type on the same machine is rejected
    assert client.post("/sensors", headers=admin_headers, json={"machine_id": mid, "sensor_type": "vibration"}).status_code == 409
    # a different type is fine -> one machine, many sensors
    assert client.post("/sensors", headers=admin_headers, json={"machine_id": mid, "sensor_type": "pressure", "normal_min": 1, "normal_max": 6}).status_code == 201
    give_work_order(mid)
    assert len(client.get(f"/machines/{mid}/sensors", headers=engineer_headers).json()) == 2

    # validation
    assert client.post("/sensors", headers=admin_headers, json={"machine_id": mid, "sensor_type": "flux"}).status_code == 422
    assert client.post("/sensors", headers=admin_headers, json={"machine_id": mid, "sensor_type": "load", "normal_min": 9, "normal_max": 2}).status_code == 422
    assert client.post("/sensors", headers=admin_headers, json={"machine_id": 424242, "sensor_type": "load"}).status_code == 404

    sid = s["sensor_id"]
    r = client.put(f"/sensors/{sid}", headers=admin_headers, json={"normal_max": 0.9})
    assert r.status_code == 200 and r.json()["normal_max"] == 0.9
    assert client.put(f"/sensors/{sid}", headers=admin_headers, json={"normal_max": 0.01}).status_code == 422
    assert client.put(f"/sensors/{sid}", headers=engineer_headers, json={"normal_max": 1.0}).status_code == 403

    assert client.delete(f"/sensors/{sid}", headers=admin_headers).status_code == 204
    assert client.delete(f"/machines/{mid}", headers=admin_headers).status_code == 204
