Versiones antiguas reales, para probar la actualización desde ellas. Son copias
exactas del repositorio; se comprueban o se regeneran con:

    git archive --format=tar 00cfaee vision/karuma_vision vision/deploy | gzip -n9

- `52dd2c9`: el servicio leía `config.toml` directamente; no había `config.aplicada.toml`.
- `00cfaee`: ya usa `config.aplicada.toml`.
