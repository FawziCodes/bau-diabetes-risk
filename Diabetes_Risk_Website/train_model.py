"""Rebuild the project's best model (tuned Random Forest) and save it for the website.

Same data cleaning, split and hyperparameters as the notebook, so the model and its test scores match.
Training here (instead of copying the notebook's .joblib) avoids scikit-learn version mismatches.

    python train_model.py
"""
import json
from pathlib import Path

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.model_selection import train_test_split

HERE = Path(__file__).parent
DATA = HERE / "diabetes_binary_5050split_health_indicators_BRFSS2015.csv"
MODEL = HERE / "model.joblib"
META = HERE / "model_meta.json"
TARGET = "Diabetes_binary"
RANDOM_STATE = 42


def train():
    df = pd.read_csv(DATA).drop_duplicates().reset_index(drop=True)
    X, y = df.drop(columns=TARGET), df[TARGET].astype(int)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.30, stratify=y, random_state=RANDOM_STATE)

    model = RandomForestClassifier(n_estimators=200, max_depth=14, min_samples_leaf=5, max_features="sqrt",
                                   random_state=RANDOM_STATE, n_jobs=-1)
    model.fit(X_train, y_train)

    pred = model.predict(X_test)
    proba = model.predict_proba(X_test)[:, 1]
    meta = {
        "model": "Random Forest (tuned)",
        "params": {"n_estimators": 200, "max_depth": 14, "min_samples_leaf": 5, "max_features": "sqrt"},
        "features": list(X.columns),
        "n_train": int(len(X_train)),
        "n_test": int(len(X_test)),
        "accuracy": round(accuracy_score(y_test, pred), 4),
        "precision": round(precision_score(y_test, pred), 4),
        "recall": round(recall_score(y_test, pred), 4),
        "f1": round(f1_score(y_test, pred), 4),
        "roc_auc": round(roc_auc_score(y_test, proba), 4),
    }
    joblib.dump(model, MODEL, compress=3)
    META.write_text(json.dumps(meta, indent=2))
    return model, meta


if __name__ == "__main__":
    _, meta = train()
    print(json.dumps(meta, indent=2))
