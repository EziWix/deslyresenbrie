"""Prépare l'animation du lecteur « Écouter » : pour chaque audio/*.mp3, écrit audio/spectres/<nom>.bin
(16 bandes de fréquences, 15 images par seconde, un octet par valeur).
À relancer après l'ajout d'un morceau (facultatif : sans ce fichier, le lecteur s'anime autrement).
Usage : python outils/spectres.py      (demande numpy et imageio_ffmpeg)"""
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import imageio_ffmpeg
import numpy as np

RACINE = Path(__file__).resolve().parent.parent
SR, IPS, BANDES, N = 22050, 15, 16, 2048


def calcule(mp3):
    sortie = RACINE / "audio" / "spectres" / (mp3.stem + ".bin")
    if sortie.exists() and "--tout" not in sys.argv:
        return f"déjà fait {mp3.stem}"
    brut = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", str(mp3), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
                          capture_output=True, check=True).stdout
    x = np.frombuffer(brut, "<i2").astype(np.float32) / 32768
    x = np.pad(x, (N // 2, N))
    pas = SR // IPS
    n = (len(x) - N) // pas
    bornes = np.geomspace(55, 8000, BANDES + 1) * N / SR
    fen = np.hanning(N).astype(np.float32)
    v = np.zeros((n, BANDES), np.float32)
    for d in range(0, n, 500):
        k = np.arange(d, min(n, d + 500))
        s = np.abs(np.fft.rfft(x[k[:, None] * pas + np.arange(N)] * fen, axis=1)) ** 2
        for b in range(BANDES):
            a = int(bornes[b])
            v[k, b] = s[:, a:max(a + 1, int(np.ceil(bornes[b + 1])))].mean(axis=1)
    db = 10 * np.log10(v + 1e-7)
    haut = np.percentile(db, 98, axis=0)
    o = np.clip((db - (haut - 38)) / 38, 0, 1) ** 1.5
    sortie.write_bytes((o * 255).astype(np.uint8).tobytes())
    return f"ok {mp3.stem} {n / IPS:.0f}s {sortie.stat().st_size // 1024} Ko, moyenne {o.mean():.2f}"


with ThreadPoolExecutor(4) as ex:
    for r in ex.map(calcule, sorted((RACINE / "audio").glob("*.mp3"))):
        print(r)
