# Diabetes Risk Check — website

A Flask website that runs the project's best model (tuned Random Forest, 74.7% test accuracy) on a person's answers,
with a rotating 3D x-ray anatomy figure.

## Run it locally
1. Install Python 3.10+.
2. In this folder:  pip install -r requirements.txt
3. Start:           python app.py
4. Open http://127.0.0.1:5000

On the first start the model is trained from the CSV (5–20 s) and saved as model.joblib.
Same cleaning, split and hyperparameters as the notebook, so the scores match.
Fonts, Three.js, the 3D model and the logo are all local: no internet needed.

## Host it on Render (free)
1. Create a new GitHub repository and upload everything in this folder (keep the folder structure).
2. On render.com: New + → Blueprint → connect the repository. Render reads render.yaml and fills everything in.
   (Or New + → Web Service, with
    Build command: pip install -r requirements.txt && python train_model.py
    Start command: gunicorn app:app --workers 1 --timeout 120
    Environment variable: PYTHON_VERSION = 3.12.7)
3. Wait for the build (2–4 min). Your site is at https://<name>.onrender.com
Note: free services sleep after 15 minutes without visits; the first visit then takes ~30–60 s.
Open the link a minute before presenting.

Netlify is not a good fit: it only runs JavaScript/Go serverless functions, so it cannot run this Python model.

## Files
- app.py — web server + /api/predict (input validation, prediction, "what would lower it" changes)
- train_model.py — rebuilds the tuned Random Forest (python train_model.py)
- render.yaml — Render deployment settings
- templates/index.html, static/ — page, styles, 3D figure (static/js/body3d.js), fonts, logo
- static/models/xbot.glb — rigged human model (X Bot by Mixamo, from the three.js examples), idle animation only
- diabetes_binary_5050split_health_indicators_BRFSS2015.csv — training data
