$ErrorActionPreference = "Stop"
$env:DJANGO_DEBUG = "true"
$env:DJANGO_SECRET_KEY = "local-development-key-change-me"

Set-Location $PSScriptRoot
python manage.py createsuperuser
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
