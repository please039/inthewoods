(() => {
    const MAIN_VOLUME_KEY = "inthewoods-main-volume";
    const AUDIO_ID = "inthewoodsAmbientAudio";
    const AUDIO_FILE = "/audio/campfiresound.mp3";

    let audio = document.getElementById(AUDIO_ID);

    if (!audio) {
        audio = document.createElement("audio");
        audio.id = AUDIO_ID;
        audio.src = AUDIO_FILE;
        audio.loop = true;
        audio.preload = "auto";
        document.body.appendChild(audio);
    }

    function applyMainVolume() {
        const savedVolume = localStorage.getItem(MAIN_VOLUME_KEY);
        const volume = savedVolume === null ? 96 : Number(savedVolume);

        if (Number.isFinite(volume)) {
            audio.volume = Math.min(1, Math.max(0, volume / 100));
        }
    }

    function tryPlayAudio() {
        applyMainVolume();

        audio.play().catch((error) => {
            console.warn("เสียงกองไฟยังเล่นไม่ได้:", error);
        });
    }

    applyMainVolume();
    tryPlayAudio();

    const mainVolumeSlider = document.getElementById("main-volume");

    if (mainVolumeSlider) {
        mainVolumeSlider.addEventListener("input", () => {
            const volume = Number(mainVolumeSlider.value);

            if (Number.isFinite(volume)) {
                audio.volume = Math.min(1, Math.max(0, volume / 100));
            }
        });
    }

    document.addEventListener("click", tryPlayAudio, { once: true });
    document.addEventListener("keydown", tryPlayAudio, { once: true });

    window.addEventListener("storage", (event) => {
        if (event.key === MAIN_VOLUME_KEY) {
            applyMainVolume();
        }
    });
})();