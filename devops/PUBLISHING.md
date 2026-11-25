# Publishing and running the images

Images use deployment configuration supplied at container start.
The build context excludes every `.env*` file at every folder depth, including templates.
Compose and Helm still supply runtime environment values outside the image.
This exclusion applies to new builds. It does not establish that older published images are clean.

## Why the web image used to be environment-specific

Next.js replaces every static `process.env.NEXT_PUBLIC_*` reference with a
string literal during `next build`. The old Dockerfile passed the endpoint URLs
and the treasury address as build args, so those values were compiled into the
client bundle and each deployment needed its own image.

The app now resolves that configuration at container start instead:

1. The root layout is `dynamic = "force-dynamic"`, so it renders per request
   rather than being prerendered at build time.
2. `RuntimeConfigScript` reads the container's environment on the server and
   writes it into an inline `<script>` in `<head>`, ahead of the app bundles.
3. Client code calls `getRuntimeConfig()` (see
   `apps/web/features/runtime-config/`) instead of touching `process.env`.

The build therefore runs with **no** `NEXT_PUBLIC_*` variables set. Setting one
during a build would inline it as a fallback and partly defeat the mechanism.

## Publishing

First verify the environment-file exclusion with Docker running:

```sh
DOCKER_IGNORE_TEST=true node --test devops/test/docker-env-exclusion.test.mjs
```

The check uses synthetic files. It confirms that Docker excludes environment files and retains ordinary application files.
Inspect replacement image layers before release. Do not print secret values during inspection.

```sh
docker login                          # as the namespace owner
./devops/scripts/publish-images.sh    # tags from the current commit
```

The script refuses to run on a dirty working tree, because the tag would not
identify the code inside the image. Override with `ALLOW_DIRTY=true` only for
throwaway builds.

It builds four image targets for `linux/arm64` and `linux/amd64`:

| Dockerfile target | Pushed to                                                                                                                                                                 | Contents                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `web`             | `dt-web`                                                                                                                                                                  | Next.js standalone server, static assets, public dir                          |
| `backoffice`      | `dt-backoffice`                                                                                                                                                           | Offline-first signer and submitter UI                                         |
| `docs`            | `dt-docs`                                                                                                                                                                 | Static documentation site behind nginx, served at `/docs/`                    |
| `base`            | `dt-api`, `dt-api-migrate`, `dt-indexer`, `dt-indexer-api`, `dt-processor`, `dt-processor-api`, `dt-voting-ledger-scheduler`, `dt-proving-worker`, `dt-proving-scheduler` | the pnpm workspace; services differ only by the command the orchestrator runs |

The script builds one architecture at a time, in `PLATFORMS` order. It builds
all targets for `linux/arm64` first, then all targets for `linux/amd64`. Each
build pushes a per-architecture tag, for example `dt-web:<tag>-arm64`. When all
builds succeed, the script joins these tags into the multi-architecture `<tag>`
and `:latest`. A failed build does not move `<tag>` or `:latest`.

One build at a time uses approximately half the memory of a parallel build. A
parallel build of the docs target stopped with exit code 137 in a Docker Desktop
VM with 6 GB of memory.

Useful overrides:

```sh
NAMESPACE=my-org ./devops/scripts/publish-images.sh
PLATFORMS=linux/amd64 ./devops/scripts/publish-images.sh   # single arch, much faster
PUSH=false ./devops/scripts/publish-images.sh              # check both arches compile
MOVE_LATEST=false ./devops/scripts/publish-images.sh       # leave :latest where it is
SPLIT_PLATFORMS=false ./devops/scripts/publish-images.sh   # one parallel build, needs more memory
```

Cross-architecture builds run the foreign architecture under QEMU emulation and
are considerably slower than a native build. Building on a native runner per
architecture is the usual way to avoid that.

Confirm what was published:

```sh
docker buildx imagetools inspect minafoundation/dt-web:<tag>
```

## Previously Published Images

The September audit identified `minafoundation/dt-api:41c4809` and `minafoundation/dt-api:265b1c9` as affected images.
These references are not a complete inventory. Their current registry state is unverified.

The registry owner must inventory affected tags, shared digests, architecture manifests, and build caches.
The publisher exports registry caches with `mode=max`; include those caches in the inspection.
With owner approval, remove affected references and caches, verify their removal, and record the results.
Assess exposed credentials through the custody process. Removing an image does not revoke credentials.
Publish and verify replacement images before updating deployment references.
Repository changes alone do not complete this cleanup.

## Running the web image

```sh
docker run -p 3100:3100 \
  -e NEXT_PUBLIC_TREASURY_API_URL=https://treasury.example.org/api \
  -e NEXT_PUBLIC_INDEXER_API_URL=https://treasury.example.org/indexer \
  -e NEXT_PUBLIC_PROCESSOR_API_URL=https://treasury.example.org/processor \
  -e NEXT_PUBLIC_MINA_NODE_URL=https://treasury.example.org/mina/graphql \
  -e NEXT_PUBLIC_NETWORK_ID=devnet \
  -e TREASURY_OWNER_CONTRACT_ADDRESS=B62q... \
  -e LIFECYCLE_PERIOD_DURATION=7140 \
  minafoundation/dt-web:<tag>
```

Check that a running container picked the values up — the response contains the
snapshot the browser will read:

```sh
curl -s http://127.0.0.1:3100/ | grep -o '__TREASURY_RUNTIME_CONFIG__={.*}'
```

### Configuration reference

Every value is optional; the fallback applies when the variable is unset **or
blank**. Where two names are listed, the first wins and the second is the name
the backend services already use, so a single variable can configure both.

| Variable (first match wins)                                                      | Fallback                             | Purpose                                                              |
| -------------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| `NEXT_PUBLIC_TREASURY_API_URL`, `NEXT_PUBLIC_API_URL`                            | `http://127.0.0.1:3100/api`          | treasury API, as reached **from the browser**                        |
| `NEXT_PUBLIC_INDEXER_API_URL`                                                    | `http://127.0.0.1:3100/indexer`      | indexer API                                                          |
| `NEXT_PUBLIC_PROCESSOR_API_URL`                                                  | `http://127.0.0.1:3100/processor`    | processor API                                                        |
| `NEXT_PUBLIC_MINA_NODE_URL`                                                      | `http://127.0.0.1:3100/mina/graphql` | Mina GraphQL endpoint                                                |
| `NEXT_PUBLIC_NETWORK_ID`                                                         | `mainnet`                            | transaction and Ledger signing domain; also shown in the UI          |
| `NEXT_PUBLIC_TREASURY_OWNER_CONTRACT_ADDRESS`, `TREASURY_OWNER_CONTRACT_ADDRESS` | _(none)_                             | treasury owner contract; balance and actions are disabled without it |
| `NEXT_PUBLIC_LIFECYCLE_PERIOD_DURATION`, `LIFECYCLE_PERIOD_DURATION`             | _(none)_                             | slots per lifecycle period                                           |
| `NEXT_PUBLIC_SLOT_DURATION_MS`                                                   | _(none)_                             | slot duration, for countdowns                                        |
| `NEXT_PUBLIC_TREASURY_UI_CONFIG`                                                | UI defaults                          | optional JSON for UI text, legal and support links, phase display, and timezone; see [UI configuration](../apps/web/features/treasury-budget/README.md) |
| `NEXT_PUBLIC_PROOFS_ENABLED`                                                     | _(none)_                             | browser proof-mode input; see the main web limitation below          |
| `NEXT_PUBLIC_BUILD_SHA`, `BUILD_SHA`                                             | `unknown`                            | revision shown in the footer; baked into the image at build time     |

Keep `NEXT_PUBLIC_MINA_NODE_URL` and `NEXT_PUBLIC_NETWORK_ID` paired for one
Mina network. The application does not derive the signing domain from the URL.

The current main web create, vote, and execute flows always compile and prove.
`NEXT_PUBLIC_PROOFS_ENABLED=false` does not disable these flows. They still need
the artifacts emitted by the treasury-owner CLI `compile` command.

Proving fails with an explicit "Missing required browser prover config" error
that names the first missing value:

- `NEXT_PUBLIC_VOTE_REDUCER_VERIFICATION_KEY_JSON`
- `NEXT_PUBLIC_STAKING_LEDGER_TO_VOTING_LEDGER_VERIFICATION_KEY_JSON`
- `NEXT_PUBLIC_TREASURY_PROPOSAL_VERIFICATION_KEY_JSON`
- `NEXT_PUBLIC_EMPTY_VOTING_LEDGER_ROOT`
- `NEXT_PUBLIC_EMPTY_NULLIFIER_ROOT`

The URLs are resolved by the **browser**, not by the web container, so they must
be reachable from the user's machine. An internal address such as
`http://api:4000` will not work.

### Per-browser overrides

The in-app settings dialog stores endpoint overrides in `localStorage` under
`treasury-header-settings`. They take precedence over the container's
environment for that browser, so a returning user keeps their old endpoints
after the deployment is reconfigured. Clearing that key restores the
container's values.

The saved settings also retain `NEXT_PUBLIC_NETWORK_ID`. Clear the saved
settings when a deployment moves to a different Mina network.

## Running the docs image

```sh
docker run -p 3300:8080 minafoundation/dt-docs:<tag>
```

Open `http://127.0.0.1:3300/docs/`. The site is built for the `/docs/` path,
so a reverse proxy must forward that prefix unchanged, as the Helm chart's
proxy does. `/healthz` answers the readiness probe.

The image takes no configuration. Docusaurus bakes absolute URLs into its
output, so the build uses `https://treasury.invalid` as the documentation
origin and as the `Open Treasury` link. The image's nginx
(`devops/docker/docs-nginx.conf`) replaces that placeholder with the origin of
each request, from the `Host` and `X-Forwarded-Proto` headers. The canonical
and `og:image` tags then name the host the reader is on, and `Open Treasury`
opens the treasury application at that host's root.

## Running the whole stack from published images

`devops/compose.yml` builds locally by default. Point it at published tags
instead:

```sh
export APP_IMAGE=minafoundation/dt-api:<tag>
export WEB_IMAGE=minafoundation/dt-web:<tag>
export BACKOFFICE_IMAGE=minafoundation/dt-backoffice:<tag>
pnpm testnet:up      # already passes --no-build
```

The backend services take their configuration from `environment:` in
`compose.yml` and were never build-time specific.
