---
status: accepted
---

# A Plugin may ask the author for a network host at runtime

A Plugin for a self-hosted service can't name the author's server in its manifest, so until now it could never reach that server. A Plugin that declares the `hosts:request` Plugin Permission may call `network.requestHost({ host })`, which opens a Maibuk-owned dialog naming the Plugin and the exact host. A host the author allows there becomes a `network:<host>` Plugin Permission like any manifest host. It is the first Plugin Permission that isn't declared in the manifest. Decided in #1456, part of #1443.

The rules:

- `hosts:request` follows the domain:verb style of `files:pick`. A name under `network:` would be read as a host by the manifest host pattern. It may be required or optional, and a Built-in Plugin may get it pre-granted. Even then, each host still needs the author's approval in the dialog.
- `host` is one hostname. It is lowercased and must match the manifest host pattern (`manifest-constants.ts`), so `localhost`, dotted IPv4, and any port and scheme the manifest allows are allowed here too. A scheme, port, path, or wildcard is refused with `invalid-params` (ADR 0048: never a wildcard). The method needs a user action, like `files.pick`, and is limited by `minIntervalMs`.
- The method resolves `{ approved: true }` without a dialog when the host is already held. If the author declines, it resolves `{ approved: false }`. It also resolves `{ approved: false }`, without a dialog, for a host the manifest declares but the author revoked: a revoked manifest host comes back only from Settings. Without `hosts:request` it refuses with `permission-denied`. A Plugin holds at most 20 runtime hosts, and asking for one more is refused with an error naming the cap. A declined host may be asked for again.
- The broker's host check (`holdsNetworkHost`) accepts a granted `network:<host>` that the manifest doesn't declare only while the Plugin holds `hosts:request`. So Plugin Secrets reach a runtime host just as they reach a manifest host (ADR 0088), and the dialog says so.
- The dialog is an AlertDialog titled "<Plugin> wants to connect to <host>". It adds a line when the host is local or private. "Don't allow" is focused first and is what Escape does.
- Runtime hosts are saved in the Plugin's approval on this device and never in the Library, a Backup, or Sync. Settings lists them per Plugin under "Hosts you approved", each with its own Revoke button. Revoking takes effect on the next call and emits `permissions.changed`. They end when the author revokes the host or `hosts:request`, removes the Plugin, or runs Reset settings. Granting `hosts:request` again doesn't bring them back.
- They survive a Plugin Update, because they belong to the Plugin id, not its hash, and stay listed in Settings. They are all dropped if the update no longer declares `hosts:request`.
- Desktop and web follow the same rules. On the web, the browser's CORS rules still apply to the request (ADR 0023).

## Considered Options

- A separate "Approved Host" concept with its own store, like File Grants: rejected. Secret injection, error messages, `permissions.changed`, and the broker's check would each need a second path, even though a runtime host grants exactly what a manifest host grants.
- `permissions.requestHost`: rejected for `network.requestHost`, which sits next to the only method it unlocks.
- Only public `https` hosts: rejected. Most self-hosted servers run on `localhost`, a LAN address, or plain `http`, and they are the reason for this feature.
- Clearing runtime hosts on every Plugin Update: rejected. The author would have to approve their own server again after each update.
- Listing runtime hosts in the update review: deferred until an author asks. The review covers what the update changes, and an update cannot change these hosts; Settings lists them.
- Remembering declines: rejected. It would mean storing a second list, and the user-action requirement and `minIntervalMs` already stop a Plugin from asking over and over.

## Consequences

- A host grants every port and both schemes, as manifest hosts do. Approving `localhost` lets the Plugin reach every local service on this device, so the dialog flags local and private hosts.
- `declared` no longer lists everything a Plugin may reach. Code that lists a Plugin's network access must also read the runtime hosts from the approval.
