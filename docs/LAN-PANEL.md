# LAN-bound panel (fork)

This fork can bind the PC panel to the VM's LAN address so another machine on the same network can open the UI. Module servers stay on loopback; the panel proxies them under `/modules/<tab-id>/`.

## Configure

In `panel/profile.json`, or with environment variables:

| Setting | Env | Meaning |
| --- | --- | --- |
| `panelBindHost` | `IZ2S_PANEL_BIND` | Listen address. Use the VM LAN IP, or `0.0.0.0` to listen on all interfaces. Default `127.0.0.1`. |
| `panelPublicHost` | `IZ2S_PANEL_PUBLIC_HOST` | Host printed in the launch URL and accepted in Host/Origin checks. Must be a reachable address, not `0.0.0.0`. |

Example for a VM at `192.168.1.50`:

```json
"panelBindHost": "192.168.1.50",
"panelPublicHost": "192.168.1.50"
```

Or:

```sh
export IZ2S_PANEL_BIND=192.168.1.50
export IZ2S_PANEL_PUBLIC_HOST=192.168.1.50
```

`127.0.0.1` remains accepted in Host and Origin checks. If you bind only to the LAN IP, use an SSH tunnel that targets that IP:

```sh
ssh -L 39540:192.168.1.50:39540 user@192.168.1.50
```

If you bind `0.0.0.0` and set `panelPublicHost` to the LAN IP, both LAN access and `ssh -L 39540:127.0.0.1:39540` work.

## Deploy on a Proxmox Debian VM

1. Give the VM a DHCP reservation or static address on the LAN bridge.
2. Copy this tree onto the VM and install dependencies with `sh ./install.sh` (no `--launch` on a headless host).
3. Set `panelBindHost` / `panelPublicHost` as above.
4. Allow only the LAN subnet to reach the panel:

```sh
sudo ufw allow from 192.168.1.0/24 to any port 39540 proto tcp
sudo ufw enable
```

5. Start the panel:

```sh
./start.sh --no-open
```

The launcher prints the panel URL with its `#` token. If you already started it, read the saved URL:

```sh
python3 -c 'import json; print(json.load(open("data/state/window.json"))["url"])'
```

Or check the startup log:

```sh
tail -n 20 data/state/startup.log
```

6. Confirm locally:

```sh
curl -H "Host: 192.168.1.50:39540" http://192.168.1.50:39540/health
```

7. On another LAN machine, open the printed URL, including the `#` token. Startup also prints an SSH tunnel URL when the public host is not loopback.

If you still see only `127.0.0.1` in the URL, set `panelBindHost` / `panelPublicHost` (or the env vars above) and restart with `./start.sh --no-open --restart`.

## Security notes

- Traffic is plain HTTP. The session token is in the URL fragment and in an `iz-panel-key` cookie used for module iframes.
- Do not port-forward 39540 to the internet.
- Keep the ufw rule limited to your LAN subnet.
