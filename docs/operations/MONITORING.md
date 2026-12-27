# Web and peer verification
Compare public build identity to the selected release and verify web and peer health plus a fresh signaling handshake after changes. Follow the [deployment record](../WEB_DEPLOYMENT_2.1.1.md). A failed handshake or mismatched commit blocks completion. No continuous monitoring is claimed.

## Web bundle transfer

Velunivo's Express host emits `text/javascript` for Expo assets. Preserve **both** `text/javascript` and `application/javascript` in the Velunivo HTTPS virtual host's existing `gzip_types`, with `gzip_vary on`. Do not change global types or the signaling proxy. When checking a release, get the hashed entry script from the public index and request it with `curl --compressed`. Confirm the response includes `Content-Encoding: gzip`, `Vary: Accept-Encoding` and the correct content type. Compare the decoded bytes with the verified export and check the wire transfer size. A HEAD request alone does not measure gzip. Check health, signed-out account status and a transient PeerServer OPEN afterward.

Keep the prior host configuration private outside the web root and verify the Nginx configuration before a graceful reload. Revert only the Velunivo virtual-host edit if verification fails. Static releases use their own atomic rollback and should leave Nginx and PeerServer running.
