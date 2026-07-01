def decode_utf8(value: bytes | str | None) -> str:
    if value is None:
        return ''
    if isinstance(value, str):
        return value
    return value.decode('utf-8', errors='replace')
