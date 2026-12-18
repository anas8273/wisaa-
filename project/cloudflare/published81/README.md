# Development anchored to the published product

This folder retains the recovered release 81 modules and schema metadata. It
contains no production records or secret values. See provenance.json for the
exact release/deployment and the normalized recovery boundary.

The old `cloudflare/live-ux2` snapshot is earlier than live release 81. The old
Sites release 23 is a separate product branch. Neither is the current baseline.

The review build starts from the immutable 14 modules, applies only a guarded
AI-reservation patch, and adds isolated archive, content review, follow-up and
search modules. The static asset set is reconstructed from the recorded git
commit 63d7f1f; the asset responses embedded in the recovered live modules take
precedence. Raw help/classroom HTML and sharing JS are restored from their
pre-private revision0991d0ec because commit63 includes private-only changes.
The response parity gate pins actual read-only live-domain HTML/JS/CSS GETs.
This is not a claim of byte-for-byte verification of every hosted image/font/PDF.

The native private host was proven to serve root/classroom static files before
the Worker, ignoring the packaged run_worker_first setting. ALL assets are now
stored under /__review81_static__/ and the outer entry maps ASSETS requests
internally. Product URLs therefore reach the identity adapter and the current
public81 transformations even on an asset-first host. Keep this namespace;
the asset-first integration gate covers the previously missed dispatch layer.

The private review deployment uses trusted Sites identity and a `review81_`
database namespace. Its test data and auth adapter are isolated from the public
Google service. Production deployment is a separate, user-approved operation.
