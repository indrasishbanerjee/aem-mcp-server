# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 2.1.x | yes |
| 2.0.x | security fixes only until 2.1 is tagged |
| 1.x | no |

## Reporting a vulnerability

Email the maintainer privately. Do not open a public issue for an unpatched vulnerability.

Include:

- Affected version or commit
- Reproduction steps
- Impact
- Whether a proof of concept hits a non-Author host

## Issue #3 (SSRF in `getAssetMetadata`)

Reporter: GitHub user `ccccccctiiiiiiii-lab` (credited as `ccccccctfi` in the report).

1.x passed caller `assetPath` to Axios as `` `${assetPath}.json` `` with no path policy. The published PoC was `//127.0.0.1:7777/aem-ssrf-test`.

2.0 already required a canonical JCR path under allowed roots, so that PoC no longer left the process. 2.1 adds defense in depth:

- `AemHttpClient` accepts only Author-relative paths
- Axios `allowAbsoluteUrls: false` and `maxRedirects: 0`
- DAM tools are restricted to `AEM_ASSETS_ROOT`
- Regression tests cover the issue #3 payloads

This note is not a CVE assignment. CVE publication needs a separate maintainer review.

## Hardening defaults

- Stdio is the production transport. HTTP is lab-only and off unless `HTTP_ENABLED=true`.
- Production mutation tools stay disabled until `AEM_ALLOW_WRITES`, `AEM_ALLOW_REPLICATION`, and `AEM_ALLOW_DESTRUCTIVE` are set.
- Destructive tools require `confirmPath` equal to the target path.
