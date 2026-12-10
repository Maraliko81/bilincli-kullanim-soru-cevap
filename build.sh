#!/usr/bin/env bash
# Linux / macOS üzerinden Windows exe derleme (çapraz derleme). Go 1.24+ gerekir.
set -euo pipefail
cd "$(dirname "$0")/app"
go mod download
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o ../BilincliKullanim_SoruCevap.exe .
echo "Hazır: BilincliKullanim_SoruCevap.exe"
