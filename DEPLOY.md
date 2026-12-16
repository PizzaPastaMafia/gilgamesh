# Automatic deploy

Every push to `main` runs `.github/workflows/deploy.yml`. It builds the site
with `tools/build.mjs`, which joins and minifies the scripts and stylesheets of
`sito/` into `dist/`, and copies `dist/` to `/home/lorenzo/gilgamesh/sito` on
the server with `rsync --delete`. The nginx container mounts that folder read-only,
so the new files are live immediately; no container restart is needed.
You can also start a deploy by hand from the **Actions** tab (Run workflow).

To check the build locally: `npm ci && npm run build`, then serve `dist/`.
`sito/` still works unbuilt for development. Pull requests run the same
build in `.github/workflows/build.yml`.

## One-time setup

### 1. On the server

`rsync` must be installed (`sudo apt install rsync` on Debian/Ubuntu).

Create a key used only for deploys and allow it to log in:

```sh
ssh-keygen -t ed25519 -N "" -C "github-deploy-gilgamesh" -f ~/.ssh/gilgamesh_deploy
cat ~/.ssh/gilgamesh_deploy.pub >> ~/.ssh/authorized_keys
cat ~/.ssh/gilgamesh_deploy        # copy this for the SSH_PRIVATE_KEY secret
ssh-keyscan -p 22 pistolatronics.net   # copy this for the SSH_KNOWN_HOSTS secret
```

### 2. On GitHub

Repository → Settings → Secrets and variables → Actions → New repository secret:

| Secret | Value |
| --- | --- |
| `SSH_PRIVATE_KEY` | the whole private key, including the BEGIN/END lines |
| `SSH_HOST` | `pistolatronics.net` |
| `SSH_USER` | `lorenzo` |
| `SSH_PORT` | optional, only if SSH is not on port 22 |
| `SSH_KNOWN_HOSTS` | optional but recommended, output of `ssh-keyscan` above |

Then re-run the workflow from the Actions tab, or push to `main`.

## Server layout

```
/home/lorenzo/gilgamesh/
├── docker-compose.yml   # nginx:alpine + Traefik labels, mounts ./sito
├── .env                 # SITE_NAME=..., DOMAIN=...
└── sito/                # kept in sync with sito/ in this repo
```
