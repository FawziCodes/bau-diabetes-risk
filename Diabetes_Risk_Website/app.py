"""Diabetes risk website — serves the page and runs the tuned Random Forest.

    pip install -r requirements.txt
    python app.py            -> http://127.0.0.1:5000
"""
import json
from pathlib import Path

import joblib
import pandas as pd
from flask import Flask, jsonify, render_template, request

import train_model

HERE = Path(__file__).parent
app = Flask(__name__)


def load_model():
    """Load the saved model; retrain if it is missing or was saved by another scikit-learn version."""
    try:
        model = joblib.load(train_model.MODEL)
        meta = json.loads(train_model.META.read_text())
        return model, meta
    except Exception:
        print("Training the model (first run, about 10-20 seconds)...")
        return train_model.train()


MODEL, META = load_model()
FEATURES = META["features"]

# Allowed values for each input (BRFSS 2015 coding)
BINARY = ["HighBP", "HighChol", "CholCheck", "Smoker", "Stroke", "HeartDiseaseorAttack", "PhysActivity", "Fruits",
          "Veggies", "HvyAlcoholConsump", "AnyHealthcare", "NoDocbcCost", "DiffWalk", "Sex"]
RANGES = {"BMI": (12, 98), "GenHlth": (1, 5), "MentHlth": (0, 30), "PhysHlth": (0, 30),
          "Age": (1, 13), "Education": (1, 6), "Income": (1, 8)}

# "What if" changes a person can work on, with the lower-risk value to try
WHAT_IF = [
    ("HighBP", lambda r: 0 if r["HighBP"] == 1 else None, "Bring blood pressure under control"),
    ("HighChol", lambda r: 0 if r["HighChol"] == 1 else None, "Bring cholesterol under control"),
    ("BMI", lambda r: 24.9 if r["BMI"] >= 25 else None, "Reach a BMI below 25"),
    ("GenHlth", lambda r: 2 if r["GenHlth"] >= 3 else None, "Improve general health to “very good”"),
    ("PhysActivity", lambda r: 1 if r["PhysActivity"] == 0 else None, "Exercise in your free time"),
    ("Smoker", lambda r: 0 if r["Smoker"] == 1 else None, "Not smoking"),
    ("HvyAlcoholConsump", lambda r: 0 if r["HvyAlcoholConsump"] == 1 else None, "Cut heavy drinking"),
    ("Veggies", lambda r: 1 if r["Veggies"] == 0 else None, "Eat vegetables every day"),
    ("Fruits", lambda r: 1 if r["Fruits"] == 0 else None, "Eat fruit every day"),
]


def parse(payload):
    row, errors = {}, []
    for f in FEATURES:
        try:
            v = float(payload[f])
        except (KeyError, TypeError, ValueError):
            errors.append(f"{f} is missing or not a number")
            continue
        if f in BINARY and v not in (0, 1):
            errors.append(f"{f} must be 0 or 1")
        elif f in RANGES and not RANGES[f][0] <= v <= RANGES[f][1]:
            errors.append(f"{f} must be between {RANGES[f][0]} and {RANGES[f][1]}")
        row[f] = v
    return row, errors


@app.route("/")
def index():
    return render_template("index.html", meta=META)


@app.post("/api/predict")
def predict():
    row, errors = parse(request.get_json(silent=True) or {})
    if errors:
        return jsonify({"errors": errors}), 400

    # the person's answers + one modified copy per applicable "what if", predicted in one batch
    variants, labels = [row], []
    for feature, change, label in WHAT_IF:
        new_value = change(row)
        if new_value is not None:
            variants.append({**row, feature: new_value})
            labels.append(label)
    probs = MODEL.predict_proba(pd.DataFrame(variants, columns=FEATURES))[:, 1]

    p = float(probs[0])
    what_if = sorted(({"change": lab, "new_probability": round(float(q), 4), "delta": round(float(q) - p, 4)}
                      for lab, q in zip(labels, probs[1:])), key=lambda d: d["delta"])
    return jsonify({
        "probability": round(p, 4),
        "prediction": int(p >= 0.5),
        "what_if": [w for w in what_if if w["delta"] <= -0.01][:4],
    })


@app.get("/api/model")
def model_info():
    return jsonify(META)


if __name__ == "__main__":
    app.run(debug=False, port=5000)
