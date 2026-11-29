# Local model with Ollama (optional)

Chordy can ask a small language model, running on **your own network**, to read messy names such as
`ATAME Soda Stereo-Persiana Americana` and propose `artist + title`. It is used in two places and
only ever as a **proposal you accept**:

- **Review imports → Ask AI** (per song): fills the title and artist boxes; nothing is saved until you press Save.
- **Fill in artists → "Ask the local model about N more"**: a second pass over the songs LRCLIB knew nothing about.

Configure it in **Settings** (address, models; the page can test the server and list its models). `OLLAMA_URL` / `OLLAMA_MODEL`
in the environment still work as the default. Without an address the buttons do not appear. The only text sent is the song title, to the machine you name.

## Why it is careful

A 3B model that does not know a title will answer with an artist it has just seen in its examples.
So the code keeps an artist **only if it appears in the name it was given** (`parseSuggestion` in
`src/lib/llm-names.js`): the model reads, it does not remember. On 30 test names it got the artist right
27–29 times and never invented one; with that guard a wrong "from memory" artist is dropped.

## Setting up the server (Debian, NVIDIA GPU)

1. Install the NVIDIA user-space driver (same version as the host) and Ollama from its release tarball
   (verify `sha256sum.txt`). A ready unit is in `extras/systemd/ollama.service` (listens on 0.0.0.0:11434,
   `OLLAMA_KEEP_ALIVE=2m` so the GPU is free for other services after two idle minutes).
2. `ollama pull llama3.2:3b` (fully in a 4 GB GPU, ~0.3 s per name) and optionally `qwen3.5:4b` (a little more accurate, slower).
3. `ollama create chordy-names -f extras/ollama/chordy-names.Modelfile` — the alias the app calls.

The Ollama API has no authentication: keep it on your LAN / VPN, never on the internet.

## GPU in an LXC container (Proxmox)

The `nvidia-uvm` device gets a different major number on different boots, and an LXC container only
sees the numbers it was told about. `extras/host/nvidia-lxc-conf` writes the current numbers to
`/etc/lxc/nvidia-gpu.conf` on every boot (hooked in with `extras/host/nvidia-devices-lxc-conf.dropin`
as a drop-in of the unit that loads the NVIDIA modules), and each GPU container includes it with
`lxc.include: /etc/lxc/nvidia-gpu.conf` instead of hard-coded `lxc.cgroup2.devices.allow` lines.
