$ErrorActionPreference = "Stop"
$env:DJANGO_DEBUG = "true"
$env:DJANGO_SECRET_KEY = "local-development-key-change-me"

Set-Location $PSScriptRoot
python -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

python manage.py migrate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

python manage.py runserver 127.0.0.1:8000
