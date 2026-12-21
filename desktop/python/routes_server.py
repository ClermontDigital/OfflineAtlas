"""Directions for the desktop app: Valhalla, answering the page the way the routing container does on a NAS.

    python routes_server.py --routes DIR --port 47096

DIR holds tiles.tar, the road network that update.sh or atlas_data.py downloads. Only this computer can ask it.
"""
import argparse, json, os, sys, threading, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

ACTIONS = ('route', 'locate', 'status')


def actor_for(routes):
    import valhalla
    config = valhalla.get_config(tile_extract=os.path.join(routes, 'tiles.tar'), tile_dir='', verbose=False)
    m = config['mjolnir']
    m['traffic_extract'] = ''
    m['max_cache_size'] = 200_000_000  # a computer has room for more of the road network in memory than a NAS
    m['use_lru_mem_cache'] = True
    limits = config['service_limits']
    limits['auto']['max_distance'] = 10_000_000.0  # car directions go as far as 10,000 km
    for mode in ('auto', 'bicycle', 'pedestrian'):
        limits[mode]['max_locations'] = 10
    return valhalla.Actor(config)


class Handler(BaseHTTPRequestHandler):
    actor = None
    lock = threading.Lock()

    def send(self, code, body):
        data = body.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json;charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        action = url.path.strip('/') or 'status'
        if action not in ACTIONS:
            return self.send(404, json.dumps({'error': 'Not here', 'status_code': 404}))
        req = urllib.parse.parse_qs(url.query).get('json', [''])[0]
        try:
            with self.lock:  # one at a time: the actor isn't made to be shared
                out = getattr(self.actor, action)(req) if req or action != 'status' else self.actor.status()
            self.send(200, out if isinstance(out, str) else json.dumps(out))
        except Exception as e:
            # the same JSON as the routing container, with the error_code the page explains to people
            code = int(getattr(e, 'http_code', 0) or 400)
            body = {'error': getattr(e, 'message', '') or str(e), 'status_code': code}
            if getattr(e, 'code', None) is not None:
                body['error_code'] = e.code
            if getattr(e, 'http_message', ''):
                body['status'] = e.http_message
            self.send(code, json.dumps(body))

    def log_message(self, *args):
        pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--routes', required=True)
    ap.add_argument('--port', type=int, default=47096)
    ap.add_argument('--host', default='127.0.0.1')
    a = ap.parse_args()
    if not os.path.exists(os.path.join(a.routes, 'tiles.tar')):
        sys.exit('No road network in ' + a.routes)
    Handler.actor = actor_for(a.routes)
    server = HTTPServer((a.host, a.port), Handler)
    print(json.dumps({'listening': server.server_address[1]}), flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
