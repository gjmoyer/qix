#!/bin/bash
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"
PORT=9000

open "http://localhost:$PORT"
python3 -m http.server $PORT
