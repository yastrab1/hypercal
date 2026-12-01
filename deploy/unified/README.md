# HyperCal in the R2D2 unified stack

`docker-compose.hypercal.yml` is included by `/home/r2d2/unified/docker-compose.yml`. The source checkout is `/home/r2d2/hypercal` by default. Set `HYPERCAL_ROOT`, `HYPERCAL_UID` and `HYPERCAL_GID` if those differ on another host.

The service binds only `127.0.0.1:3791`. It reads the existing private `.env`, mounts the existing `.data` directory at `/data`, and mounts `dist/downloads` read-only for APK delivery. Existing accounts, the session signing key, private views, preferences and the shared-view SQLite database remain in place. The image runs as UID/GID 1000 with a read-only root filesystem.

Manage only this service, preserving other stack services and their overlays:

```sh
cd /home/r2d2/unified
docker compose -f docker-compose.yml build hypercal
docker compose -f docker-compose.yml up -d --no-deps hypercal
docker compose -f docker-compose.yml logs --tail 50 hypercal
```

The former `systemctl --user hypercal` service is disabled after the container becomes healthy. To roll back, stop the Compose service before starting that unit; both use the same loopback port and persistent data directory.

## Public entry point

The host's existing Tailscale daemon manages Funnel:

Live mapping on port 10000 since December 2026 (HyperCal runs with `BASE_PATH=/hypercal`; Slide owns the root):

```sh
tailscale funnel --bg --https=10000 --set-path=/hypercal  http://127.0.0.1:3791/hypercal
# un-prefixed paths kept for installed APKs, the retired root service worker and plugin webhooks
tailscale funnel --bg --https=10000 --set-path=/sw.js     http://127.0.0.1:3791/sw.js
tailscale funnel --bg --https=10000 --set-path=/download  http://127.0.0.1:3791/download
tailscale funnel --bg --https=10000 --set-path=/downloads http://127.0.0.1:3791/downloads
tailscale funnel --bg --https=10000 --set-path=/hooks     http://127.0.0.1:3791/hooks
# root belongs to the Slide presentation gateway
tailscale funnel --bg --https=10000 --set-path=/          http://127.0.0.1:17867/slide-example
tailscale funnel status
```

The public URL is `https://r2d2.tail6caf54.ts.net:10000/hypercal`. Ports 443 and 8443 already serve other private services, so they are unchanged. Funnel permission is scoped to R2D2's Tailscale IP rather than all tailnet members. Host Tailscale configuration persists separately from the application container; rebuilding the container does not reset the tailnet's Serve/Funnel configuration.

The private application `.env` uses that public URL as `APP_URL`, with `TRUST_PROXY=1` and `COOKIE_SECURE=true`. `ALLOWED_ORIGINS` retains the earlier private origin during the Android endpoint migration; it permits that exact origin without bypassing session authentication or CSRF tokens. Google OAuth also retains the older registered callbacks, adding the public URL followed by `/auth/google/callback` (including `BASE_PATH` when one is set).

To disable just HyperCal's public entry point:

```sh
tailscale funnel --https=10000 off
```

Do not reset the whole Serve/Funnel configuration: other services use it.

### Serving under `/hypercal` (BASE_PATH)

HyperCal can share port 10000 with other apps by serving under a path prefix. The application reads `BASE_PATH` from its private `.env` at runtime; the image does not change. Without `BASE_PATH` it serves at `/` as before.

1. In Google Cloud Console, add the redirect URI `https://r2d2.tail6caf54.ts.net:10000/hypercal/auth/google/callback` to the OAuth client (keep the existing ones until the switch is verified).
2. In `/home/r2d2/hypercal/.env`, set:

   ```dotenv
   BASE_PATH=/hypercal
   APP_URL=https://r2d2.tail6caf54.ts.net:10000/hypercal
   ```

   Then recreate only `hypercal` (`docker compose -f docker-compose.yml up -d --no-deps hypercal`). The container health check follows `BASE_PATH`.
3. Map the Funnel path **without stripping the prefix**, then remove the root mapping:

   ```sh
   tailscale funnel --bg --https=10000 --set-path=/hypercal http://127.0.0.1:3791/hypercal
   tailscale funnel status
   ```

   Port 8446 (tailnet, listed in `ALLOWED_ORIGINS`) can keep mapping `/` to `http://127.0.0.1:3791`: the server redirects un-prefixed page loads to `/hypercal/` and rejects un-prefixed writes with 404. The session cookie is scoped to `Path=/hypercal`; because every page and API call lives under the prefix on both origins, it works on both.
4. Set the repository Actions variable `HYPERCAL_ANDROID_URL` to `https://r2d2.tail6caf54.ts.net:10000/hypercal` so new APKs load the prefixed UI. Installed APKs built for the root URL keep loading `/` on port 10000, which Funnel no longer forwards, so they need the new APK. The native updater keeps using fixed, un-prefixed `/downloads/android-update.json` and `/download` on port 10000. If Funnel no longer forwards those root paths, installed APKs cannot self-update until the updater learns the prefix, so either also map `/download` and `/downloads` on port 10000 or reinstall the APK.

`scripts/deploy/r2d2.sh` reads `BASE_PATH` from the running container and verifies health, update metadata, the APK and the served HTML under the prefix, plus the 302 from `/`.

## CI deployment

`.github/workflows/deploy.yml` follows successful `main` push runs of **Build and
 test**. A repository-scoped runner named `hypercal-r2d2-deploy` on R2D2 has only
 the custom `hypercal-deploy-r2d2` label. It runs as the existing `r2d2` user via
 `systemctl --user status hypercal-actions-runner.service`; its installation is
 `/home/r2d2/hypercal-actions-runner`. No SSH key or personal GitHub token is
 stored in CI. Registration uses GitHub's short-lived runner registration token.

The deployment checks out the successful build's exact SHA, skips superseded
main builds, downloads its signed Android artifact, and verifies its checksum
and update metadata. `scripts/deploy/r2d2.sh` builds an image labeled with that
SHA and recreates only `hypercal`. The browser worker, account data and private
configuration remain in place. Payload files are replaced atomically and update
metadata is published last, preserving the existing downloads bind mount.

CI verifies container health, image revision, public HTML, update metadata and
the complete downloaded APK. Failure restores the previous image and Android
files. The last successful SHA is recorded in `/home/r2d2/hypercal/.deployed-sha`.
The dedicated runner uses [GitHub's service entry point](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/configure-the-application?platform=linux)
under the existing user service manager, which has lingering enabled.
