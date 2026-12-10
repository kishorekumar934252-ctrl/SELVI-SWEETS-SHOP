from pathlib import Path

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import FileResponse, Http404
from django.shortcuts import render
from django.urls import include, path, re_path
from store import api


FRONTEND_DIR = settings.FRONTEND_DIR.resolve()
PUBLIC_FILES = {
    "": ("index.html", "text/html; charset=utf-8"),
    "styles.css": ("styles.css", "text/css; charset=utf-8"),
    "app.js": ("app.js", "text/javascript; charset=utf-8"),
    "manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "service-worker.js": ("service-worker.js", "text/javascript; charset=utf-8"),
    "icon.svg": ("icon.svg", "image/svg+xml"),
    "robots.txt": ("robots.txt", "text/plain; charset=utf-8"),
}


def frontend_file(request, filename=""):
    public_file = PUBLIC_FILES.get(filename)
    if not public_file:
        raise Http404
    disk_path = FRONTEND_DIR / public_file[0]
    if not disk_path.is_file():
        raise Http404
    response = FileResponse(disk_path.open("rb"), content_type=public_file[1])
    response["Cache-Control"] = "no-cache" if filename in {"", "app.js", "service-worker.js"} else "public, max-age=3600"
    return response


def frontend_asset(request, asset_path):
    root = (FRONTEND_DIR / "assets").resolve()
    disk_path = (root / asset_path).resolve()
    if root not in disk_path.parents or not disk_path.is_file() or disk_path.suffix.lower() != ".svg":
        raise Http404
    return FileResponse(disk_path.open("rb"), content_type="image/svg+xml")


def custom_404(request, exception):
    return render(request, "404.html", status=404)


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("store.urls")),
    re_path(r"^assets/(?P<asset_path>.+)$", frontend_asset),
    re_path(r"^(?P<filename>styles\.css|app\.js|manifest\.webmanifest|service-worker\.js|icon\.svg|robots\.txt)?$", frontend_file),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

handler404 = custom_404
