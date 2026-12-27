import os
import json
import requests
from flask import Flask, request, Response, send_from_directory, jsonify

app = Flask(__name__, static_folder='.')
COOKIE_FILE = 'cookies.json'

session = requests.Session()
session.headers.update({
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
})

if os.path.exists(COOKIE_FILE):
    try:
        with open(COOKIE_FILE, 'r', encoding='utf-8') as f:
            session.cookies.update(json.load(f))
    except Exception:
        pass

@app.route('/')
def index():
    return send_from_directory('.', 'index.html')

@app.route('/proxy')
def proxy():
    target_url = request.args.get('url')
    if not target_url:
        return "URLが指定されていません", 400

    try:
        resp = session.get(target_url, allow_redirects=True, timeout=15)
        with open(COOKIE_FILE, 'w', encoding='utf-8') as f:
            json.dump(requests.utils.dict_from_cookiejar(session.cookies), f, ensure_ascii=False, indent=2)

        excluded_headers = ['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'x-frame-options', 'content-security-policy']
        headers = [(name, value) for (name, value) in resp.raw.headers.items() if name.lower() not in excluded_headers]

        return Response(resp.content, resp.status_code, headers)
    except Exception as e:
        return f"Proxy Error: {str(e)}", 500

@app.route('/api/cookies', methods=['GET', 'POST', 'DELETE'])
def manage_cookies():
    if request.method == 'GET':
        return jsonify(requests.utils.dict_from_cookiejar(session.cookies))
    elif request.method == 'POST':
        data = request.json
        session.cookies.clear()
        session.cookies.update(data)
        with open(COOKIE_FILE, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        return jsonify({"status": "loaded"})
    elif request.method == 'DELETE':
        session.cookies.clear()
        if os.path.exists(COOKIE_FILE):
            os.remove(COOKIE_FILE)
        return jsonify({"status": "cleared"})

if __name__ == '__main__':
    # Pterodactyl等のコンテナ環境(SERVER_PORT)と一般的な環境(PORT)の両方に対応
    port = int(os.environ.get('SERVER_PORT') or os.environ.get('PORT') or 8080)
    app.run(host='0.0.0.0', port=port)
