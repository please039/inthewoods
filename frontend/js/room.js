const roomId = window.location.pathname.split("/").pop();

const roomNameElement = document.getElementById("roomName");
const memberCountElement = document.getElementById("memberCount");
const membersListElement = document.getElementById("membersList");
const memberStageElement = document.getElementById("memberStage");
const messageElement = document.getElementById("message");
const leaveButton = document.getElementById("leaveButton");

const membersButton = document.getElementById("membersButton");
const settingsButton = document.getElementById("settingsButton");
const membersPopup = document.getElementById("membersPopup");
const settingsPopup = document.getElementById("settingsPopup");

const chatToggle = document.getElementById("chatToggle");
const chatPanel = document.getElementById("chatPanel");
const chatChevron = document.getElementById("chatChevron");
const selfMicButton = document.getElementById("selfMicButton");

const chatMessagesElement = document.getElementById("chatMessages");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const sendButton = document.getElementById("sendButton");

const mainVolume = document.getElementById("mainVolume");
const userVolume = document.getElementById("userVolume");

const displayedMessageIds = new Set();
const mutedMemberIds = new Set();
const micStates = new Map();

const memberVolumes = new Map();
let memberVolumeMenu = null;

let chatPolling = null;
let isLoadingMessages = false;
let isChatOpen = true;
let isSelfMicMuted = false;
let currentMembers = [];
let currentUserId = "";
let roomMaxMembers = 8;
let socket = null;
let hasJoinedVoice = false;
let localAudioStream = null;
let isStartingVoice = false;

// ป้องกันการออกจากห้องซ้ำหลายครั้ง
let isLeavingRoom = false;

// การสื่อสาร WebRTC
const peerConnections = new Map();
const remoteAudioElements = new Map();
const peerUserIds = new Map();
const pendingIceCandidates = new Map();
const voicePeers = new Map();
const pendingVoiceSignals = [];

const ICE_SERVERS = {
    iceServers: [
        { urls: "stun:stun.l.google.com:19302" }
    ]
};

// ------------------------------
// ตัวช่วยจัดการสมาชิก
// ------------------------------

// ดึงรหัสสมาชิกจากข้อมูลที่มี พร้อมสร้างรหัสสำรองเมื่อไม่มีข้อมูลรหัส
function getMemberId(member, index) {
    if (typeof member === "string") {
        return member;
    }

    return String(
        member.userId ||
        member._id ||
        member.id ||
        member.username ||
        member.displayName ||
        `member-${index}`
    );
}

// เลือกชื่อที่ใช้แสดง โดยเรียงลำดับจากชื่อที่แสดง ชื่อผู้ใช้ และชื่อทั่วไป
function getMemberName(member) {
    if (typeof member === "string") {
        return member;
    }

    return (
        member.displayName ||
        member.username ||
        member.name ||
        "Room member"
    );
}

// ดึง URL รูปโปรไฟล์จากฟิลด์ที่อาจใช้เก็บรูปแบบต่าง ๆ
function getMemberAvatar(member) {
    if (typeof member === "string") {
        return "";
    }

    return (
        member.profileImage ||
        member.profilePicture ||
        member.avatar ||
        member.image ||
        ""
    );
}

// ------------------------------
// ไอคอนไมโครโฟน
// ------------------------------

// สร้างไอคอนไมโครโฟนตามสถานะเปิดหรือปิดเสียง
function createMicIcon(isMuted) {
    const wrapper = document.createElement("span");

    wrapper.innerHTML = isMuted
        ? `
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="9" y="2" width="6" height="13" rx="3"
                    stroke="currentColor" stroke-width="2"/>
                <path d="M5 11V12C5 16 8 19 12 19C16 19 19 16 19 12V11M12 19V22M8 22H16"
                    stroke="currentColor" stroke-width="2"
                    stroke-linecap="round"/>
                <path d="M3 3L21 21"
                    stroke="currentColor" stroke-width="2.5"
                    stroke-linecap="round"/>
            </svg>
        `
        : `
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="9" y="2" width="6" height="13" rx="3"
                    stroke="currentColor" stroke-width="2"/>
                <path d="M5 11V12C5 16 8 19 12 19C16 19 19 16 19 12V11M12 19V22M8 22H16"
                    stroke="currentColor" stroke-width="2"
                    stroke-linecap="round"/>
            </svg>
        `;

    return wrapper.firstElementChild;
}

// สร้างรูปโปรไฟล์ของสมาชิก หรือใช้อักษรแรกของชื่อแทนเมื่อไม่มีรูป
function createAvatar(member, name) {
    const avatar = document.createElement("span");
    avatar.className = "member-avatar";

    const imageUrl = getMemberAvatar(member);

    if (imageUrl) {
        const image = document.createElement("img");
        image.src = imageUrl;
        image.alt = "";

        // แสดงอักษรย่อแทนเมื่อโหลดรูปโปรไฟล์ไม่สำเร็จ
        image.onerror = () => {
            avatar.replaceChildren();
            avatar.textContent = name.charAt(0).toUpperCase();
        };

        avatar.appendChild(image);
    } else {
        avatar.textContent = name.charAt(0).toUpperCase();
    }

    return avatar;
}

// ------------------------------
// ระดับเสียงหลักและเสียงจากระยะไกล
// ------------------------------

const MAIN_VOLUME_KEY = "inthewoods-main-volume";
const USER_VOLUME_KEY = "inthewoods-user-volume";
const AMBIENT_AUDIO_ID = "inthewoodsAmbientAudio";

// อ่านระดับเสียงที่บันทึกไว้ ตรวจสอบค่า และจำกัดให้อยู่ในช่วง 0–100
function getSavedVolume(key, fallback = 96) {
    const savedValue = localStorage.getItem(key);

    if (savedValue === null) {
        return fallback;
    }

    const volume = Number(savedValue);

    if (!Number.isFinite(volume)) {
        return fallback;
    }

    return Math.max(0, Math.min(100, volume));
}

// โหลดค่าระดับเสียงที่บันทึกไว้
if (mainVolume) {
    mainVolume.value = String(getSavedVolume(MAIN_VOLUME_KEY, 96));
}

if (userVolume) {
    userVolume.value = String(getSavedVolume(USER_VOLUME_KEY, 96));
}

// ระดับเสียงสมาชิกควบคุมเฉพาะเสียงไมโครโฟนของสมาชิกคนอื่น
function getRemoteUserVolume() {
    return Math.max(
        0,
        Math.min(1, Number(userVolume?.value ?? 96) / 100)
    );
}

// ปรับเสียงสมาชิกในห้อง โดยไม่ใช้ระดับเสียงหลัก
function applyRemoteAudioVolume() {
    for (const [socketId, audio] of remoteAudioElements.entries()) {
        const userId = peerUserIds.get(socketId);
        const normalizedUserId = userId ? String(userId) : "";

        const isLocallyMuted =
            normalizedUserId &&
            mutedMemberIds.has(normalizedUserId);

        const individualVolume =
            memberVolumes.get(normalizedUserId) ?? 100;

        audio.volume = isLocallyMuted
            ? 0
            : getRemoteUserVolume() * (individualVolume / 100);

        audio.muted = Boolean(isLocallyMuted);
    }
}

// ระดับเสียงหลักควบคุมเฉพาะเสียงกองไฟ
function applyCampfireVolume() {
    const campfireAudio = document.getElementById(AMBIENT_AUDIO_ID);

    if (campfireAudio) {
        campfireAudio.volume = Math.max(
            0,
            Math.min(1, Number(mainVolume?.value ?? 96) / 100)
        );
    }
}

// บันทึกระดับเสียงหลักและปรับเสียงกองไฟเมื่อค่าถูกเปลี่ยน
mainVolume?.addEventListener("input", () => {
    localStorage.setItem(MAIN_VOLUME_KEY, mainVolume.value);
    applyCampfireVolume();
});

// บันทึกระดับเสียงสมาชิกและปรับเสียงไมโครโฟนเมื่อค่าถูกเปลี่ยน
userVolume?.addEventListener("input", () => {
    localStorage.setItem(USER_VOLUME_KEY, userVolume.value);
    applyRemoteAudioVolume();
});

// ซิงก์ระดับเสียงเมื่อค่าในพื้นที่จัดเก็บเปลี่ยนจากหน้าตั้งค่าหรือแท็บอื่น
window.addEventListener("storage", (event) => {
    if (event.key === MAIN_VOLUME_KEY && mainVolume) {
        mainVolume.value = String(getSavedVolume(MAIN_VOLUME_KEY, 96));
        applyCampfireVolume();
    }

    if (event.key === USER_VOLUME_KEY && userVolume) {
        userVolume.value = String(getSavedVolume(USER_VOLUME_KEY, 96));
        applyRemoteAudioVolume();
    }
});

// ใช้ค่าที่โหลดมาตอนเปิดหน้าห้อง
applyRemoteAudioVolume();
applyCampfireVolume();

// ------------------------------
// เมนูปรับระดับเสียงรายสมาชิก
// ------------------------------

// ปิดและนำเมนูปรับเสียงสมาชิกออกจากหน้า
function closeMemberVolumeMenu() {
    if (memberVolumeMenu) {
        memberVolumeMenu.remove();
        memberVolumeMenu = null;
    }
}

// สร้างและแสดงเมนูสำหรับปรับระดับเสียงของสมาชิกที่เลือก
function openMemberVolumeMenu(memberId, memberName, x, y) {
    closeMemberVolumeMenu();

    const currentVolume = memberVolumes.get(memberId) ?? 100;

    const menu = document.createElement("div");
    menu.className = "member-volume-menu";

    Object.assign(menu.style, {
        position: "fixed",
        left: `${Math.max(8, Math.min(x, window.innerWidth - 304))}px`,
        top: `${Math.max(8, Math.min(y, window.innerHeight - 220))}px`,
        zIndex: "9999",
        width: "280px",
        padding: "20px",
        background: "#24180f",
        color: "#fffaf0",
        border: "1px solid #8b5a2b",
        borderRadius: "14px",
        boxShadow: "0 10px 30px rgba(0,0,0,.4)",
        fontFamily: "inherit",
        boxSizing: "border-box"
    });

    const title = document.createElement("div");
    title.textContent = `ปรับเสียงของ ${memberName}`;

    Object.assign(title.style, {
        marginBottom: "18px",
        fontSize: "16px",
        fontWeight: "600",
        lineHeight: "1.5",
        overflowWrap: "anywhere"
    });

    const valueRow = document.createElement("div");

    Object.assign(valueRow.style, {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        marginBottom: "12px"
    });

    const volumeLabel = document.createElement("span");
    volumeLabel.textContent = "ระดับเสียง";
    volumeLabel.style.fontSize = "14px";

    const value = document.createElement("span");
    value.textContent = `${currentVolume}%`;

    Object.assign(value.style, {
        fontSize: "18px",
        fontWeight: "700",
        fontVariantNumeric: "tabular-nums"
    });

    valueRow.append(volumeLabel, value);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.step = "1";
    slider.value = String(currentVolume);
    slider.setAttribute("aria-label", `ปรับเสียงของ ${memberName}`);

    Object.assign(slider.style, {
        display: "block",
        width: "100%",
        height: "28px",
        margin: "0",
        cursor: "pointer"
    });

    // อัปเดตระดับเสียงของสมาชิกทันทีเมื่อเลื่อนแถบปรับเสียง
    slider.addEventListener("input", () => {
        const volume = Number(slider.value);

        memberVolumes.set(memberId, volume);
        value.textContent = `${volume}%`;

        applyRemoteAudioVolume();
    });

    const buttonRow = document.createElement("div");

    Object.assign(buttonRow.style, {
        display: "flex",
        justifyContent: "flex-end",
        marginTop: "18px"
    });

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.textContent = "ปิด";

    Object.assign(closeButton.style, {
        padding: "8px 18px",
        border: "1px solid #8b5a2b",
        borderRadius: "8px",
        background: "#3b2818",
        color: "#fffaf0",
        font: "inherit",
        fontSize: "14px",
        cursor: "pointer"
    });

    closeButton.addEventListener("click", closeMemberVolumeMenu);

    buttonRow.appendChild(closeButton);
    menu.append(title, valueRow, slider, buttonRow);

    document.body.appendChild(menu);
    memberVolumeMenu = menu;

    // ป้องกันการคลิกภายในเมนูไม่ให้ปิดเมนูจากตัวจัดการคลิกภายนอก
    menu.addEventListener("click", (event) => {
        event.stopPropagation();
    });
}

// ปิดเมนูปรับเสียงเมื่อคลิกนอกเมนู
document.addEventListener("click", (event) => {
    if (
        memberVolumeMenu &&
        !memberVolumeMenu.contains(event.target)
    ) {
        closeMemberVolumeMenu();
    }
});

// ปิดเมนูปรับเสียงเมื่อกดปุ่ม Escape
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        closeMemberVolumeMenu();
    }
});

// ------------------------------
// สถานะไมโครโฟนบนเวที
// ------------------------------

// สร้างป้ายสถานะไมโครโฟนของสมาชิกบนเวที
function createMicStatus(memberId, memberName) {
    const isMuted =
        micStates.get(memberId) === true ||
        mutedMemberIds.has(memberId);

    const status = document.createElement("span");
    status.className = "member-mic-status";
    status.classList.toggle("is-muted", isMuted);

    status.setAttribute(
        "aria-label",
        isMuted
            ? `${memberName} ถูก mute หรือปิดไมค์`
            : `${memberName} เปิดไมค์`
    );

    status.title = isMuted
        ? "ปิดไมค์หรือถูก mute ฝั่งคุณ"
        : "เปิดไมค์";

    status.appendChild(createMicIcon(isMuted));

    return status;
}

// ------------------------------
// ไมโครโฟนของตัวเอง
// ------------------------------

// อัปเดตหน้าตาและข้อความช่วยการเข้าถึงของปุ่มไมโครโฟนตัวเอง
function updateSelfMicButton() {
    selfMicButton.classList.toggle("is-muted", isSelfMicMuted);
    selfMicButton.setAttribute("aria-pressed", String(isSelfMicMuted));

    selfMicButton.setAttribute(
        "aria-label",
        isSelfMicMuted ? "เปิดไมค์ของฉัน" : "ปิดไมค์ของฉัน"
    );

    const oldIcon = selfMicButton.querySelector("svg");

    if (oldIcon) {
        oldIcon.replaceWith(createMicIcon(isSelfMicMuted));
    }
}

// เปลี่ยนสถานะไมโครโฟนตัวเอง พร้อมอัปเดตหน้าจอและแจ้งสมาชิกในห้อง
function setLocalMicMuted(muted) {
    isSelfMicMuted = Boolean(muted);

    if (localAudioStream) {
        localAudioStream.getAudioTracks().forEach((track) => {
            track.enabled = !isSelfMicMuted;
        });
    }

    updateSelfMicButton();

    if (currentUserId) {
        micStates.set(currentUserId, isSelfMicMuted);
    }

    renderMembers(currentMembers);

    if (socket?.connected && hasJoinedVoice) {
        socket.emit("voiceMute", {
            muted: isSelfMicMuted
        });
    }
}

// สลับสถานะไมโครโฟนตัวเองระหว่างเปิดกับปิด
function toggleSelfMic() {
    resumeRemoteAudio();

    setLocalMicMuted(!isSelfMicMuted);

    if (!localAudioStream && !isSelfMicMuted) {
        startLocalVoice();
    }
}

selfMicButton.addEventListener("click", toggleSelfMic);

// ------------------------------
// เสียง WebRTC
// ------------------------------

// ขอสิทธิ์ใช้ไมโครโฟนและเริ่มเชื่อมต่อเสียงกับสมาชิกคนอื่น
async function startLocalVoice() {
    if (isStartingVoice || localAudioStream || isLeavingRoom) {
        return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
        messageElement.textContent =
            "เบราว์เซอร์นี้ไม่รองรับการใช้ไมค์ กรุณาเปิดเว็บผ่าน localhost หรือ HTTPS";
        return;
    }

    isStartingVoice = true;

    try {
        localAudioStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false
        });

        localAudioStream.getAudioTracks().forEach((track) => {
            track.enabled = !isSelfMicMuted;
        });

        messageElement.textContent = "";

        for (const peerConnection of peerConnections.values()) {
            addLocalTracksToPeer(peerConnection);
        }

        while (pendingVoiceSignals.length > 0) {
            const signal = pendingVoiceSignals.shift();
            await processVoiceSignal(signal);
        }

        for (const [peerSocketId, peer] of voicePeers.entries()) {
            if (peerSocketId !== socket?.id) {
                await createOfferIfNeeded(peerSocketId, peer.userId);
            }
        }
    } catch (error) {
        console.error("getUserMedia failed:", error);

        if (error.name === "NotAllowedError") {
            messageElement.textContent =
                "เบราว์เซอร์ไม่อนุญาตให้ใช้ไมค์ กรุณาตรวจสอบสิทธิ์ไมค์ของเว็บไซต์";
        } else if (error.name === "NotFoundError") {
            messageElement.textContent = "ไม่พบไมค์ที่ใช้งานได้บนอุปกรณ์นี้";
        } else {
            messageElement.textContent =
                `เปิดไมค์ไม่สำเร็จ: ${error.message || error.name}`;
        }
    } finally {
        isStartingVoice = false;
    }
}

// เพิ่มแทร็กเสียงในเครื่องไปยังการเชื่อมต่อกับสมาชิก หากยังไม่มีแทร็กนั้น
function addLocalTracksToPeer(peerConnection) {
    if (!localAudioStream || !peerConnection) {
        return;
    }

    const senders = peerConnection.getSenders();

    localAudioStream.getAudioTracks().forEach((track) => {
        const alreadyAdded = senders.some(
            (sender) => sender.track?.id === track.id
        );

        if (!alreadyAdded) {
            peerConnection.addTrack(track, localAudioStream);
        }
    });
}

// สร้างหรือคืนค่าการเชื่อมต่อ WebRTC พร้อมลงทะเบียนเหตุการณ์เสียงและเครือข่าย
function createPeerConnection(peerSocketId, peerUserId) {
    if (peerConnections.has(peerSocketId)) {
        const existing = peerConnections.get(peerSocketId);

        if (peerUserId) {
            peerUserIds.set(peerSocketId, String(peerUserId));
        }

        addLocalTracksToPeer(existing);

        return existing;
    }

    const peerConnection = new RTCPeerConnection(ICE_SERVERS);

    peerConnections.set(peerSocketId, peerConnection);

    if (peerUserId) {
        peerUserIds.set(peerSocketId, String(peerUserId));
    }

    addLocalTracksToPeer(peerConnection);

    // ส่งข้อมูล ICE candidate ไปยังสมาชิกปลายทางเพื่อช่วยสร้างการเชื่อมต่อ
    peerConnection.onicecandidate = (event) => {
        if (event.candidate && socket?.connected) {
            socket.emit("voiceSignal", {
                targetSocketId: peerSocketId,
                type: "ice-candidate",
                signal: event.candidate
            });
        }
    };

    // สร้างองค์ประกอบเสียงและเล่นแทร็กเสียงที่ได้รับจากสมาชิก
    peerConnection.ontrack = (event) => {
        let audio = remoteAudioElements.get(peerSocketId);

        if (!audio) {
            audio = document.createElement("audio");
            audio.autoplay = true;
            audio.playsInline = true;
            audio.setAttribute("aria-label", "เสียงสมาชิกในห้อง");
            audio.style.display = "none";

            document.body.appendChild(audio);
            remoteAudioElements.set(peerSocketId, audio);
        }

        const [remoteStream] = event.streams;

        if (remoteStream) {
            audio.srcObject = remoteStream;
        }

        applyRemoteAudioVolume();
        playRemoteAudio(audio);
    };

    // ลบการเชื่อมต่อเมื่อสถานะการเชื่อมต่อล้มเหลวหรือปิดลง
    peerConnection.onconnectionstatechange = () => {
        const state = peerConnection.connectionState;
        console.log("WebRTC connection:", peerSocketId, state);

        if (state === "failed" || state === "closed") {
            removePeerConnection(peerSocketId);
        }
    };

    // บันทึกสถานะ ICE สำหรับตรวจสอบการเชื่อมต่อ
    peerConnection.oniceconnectionstatechange = () => {
        console.log(
            "WebRTC ICE state:",
            peerSocketId,
            peerConnection.iceConnectionState
        );
    };

    return peerConnection;
}

// สร้างและส่งข้อเสนอ WebRTC เมื่อเงื่อนไขการเริ่มต้นการเชื่อมต่อครบถ้วน
async function createOfferIfNeeded(peerSocketId, peerUserId) {
    if (!localAudioStream || !socket?.connected || isLeavingRoom) {
        return;
    }

    if (socket.id.localeCompare(peerSocketId) >= 0) {
        return;
    }

    const existingConnection = peerConnections.get(peerSocketId);

    if (
        existingConnection &&
        existingConnection.signalingState !== "stable"
    ) {
        return;
    }

    const peerConnection = createPeerConnection(
        peerSocketId,
        peerUserId
    );

    try {
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);

        socket.emit("voiceSignal", {
            targetSocketId: peerSocketId,
            type: "offer",
            signal: peerConnection.localDescription
        });
    } catch (error) {
        console.error("Create offer failed:", error);
    }
}

// ตรวจสอบสัญญาณเสียงที่ได้รับ แล้วพักไว้หากยังไม่ได้เปิดไมโครโฟน
async function handleVoiceSignal(data) {
    if (!data?.fromSocketId || !data?.type || !data?.signal) {
        return;
    }

    if (!localAudioStream) {
        pendingVoiceSignals.push(data);
        return;
    }

    await processVoiceSignal(data);
}

// ประมวลผล offer, answer และ ICE candidate เพื่อเจรจาการเชื่อมต่อเสียง
async function processVoiceSignal(data) {
    const peerSocketId = data.fromSocketId;
    const peerInfo = voicePeers.get(peerSocketId) || {};

    const peerConnection = createPeerConnection(
        peerSocketId,
        peerInfo.userId
    );

    try {
        if (data.type === "offer") {
            await peerConnection.setRemoteDescription(
                new RTCSessionDescription(data.signal)
            );

            const queuedCandidates =
                pendingIceCandidates.get(peerSocketId) || [];

            for (const candidate of queuedCandidates) {
                await peerConnection.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            }

            pendingIceCandidates.delete(peerSocketId);

            const answer = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answer);

            socket.emit("voiceSignal", {
                targetSocketId: peerSocketId,
                type: "answer",
                signal: peerConnection.localDescription
            });
        } else if (data.type === "answer") {
            await peerConnection.setRemoteDescription(
                new RTCSessionDescription(data.signal)
            );

            const queuedCandidates =
                pendingIceCandidates.get(peerSocketId) || [];

            for (const candidate of queuedCandidates) {
                await peerConnection.addIceCandidate(
                    new RTCIceCandidate(candidate)
                );
            }

            pendingIceCandidates.delete(peerSocketId);
        } else if (data.type === "ice-candidate") {
            if (peerConnection.remoteDescription) {
                await peerConnection.addIceCandidate(
                    new RTCIceCandidate(data.signal)
                );
            } else {
                const queuedCandidates =
                    pendingIceCandidates.get(peerSocketId) || [];

                queuedCandidates.push(data.signal);
                pendingIceCandidates.set(
                    peerSocketId,
                    queuedCandidates
                );
            }
        }
    } catch (error) {
        console.error("Handle voice signal failed:", error);
    }
}

// เริ่มเล่นเสียงจากสมาชิก และแจ้งเมื่อเบราว์เซอร์บล็อกการเล่น
function playRemoteAudio(audio) {
    if (!audio) {
        return;
    }

    const playPromise = audio.play();

    if (playPromise?.catch) {
        // แจ้งผู้ใช้หากเบราว์เซอร์ปฏิเสธการเล่นเสียง
        playPromise.catch((error) => {
            console.warn("Audio playback was blocked:", error);
            messageElement.textContent =
                "เบราว์เซอร์บล็อกการเล่นเสียง ลองกดปุ่มไมค์ด้านล่างหนึ่งครั้ง";
        });
    }
}

// สั่งเล่นเสียงจากสมาชิกทั้งหมดอีกครั้งหลังการโต้ตอบของผู้ใช้
function resumeRemoteAudio() {
    for (const audio of remoteAudioElements.values()) {
        playRemoteAudio(audio);
    }
}

// ปิดและล้างข้อมูลการเชื่อมต่อเสียงของสมาชิกที่ระบุ
function removePeerConnection(peerSocketId) {
    const peerConnection = peerConnections.get(peerSocketId);

    if (peerConnection) {
        peerConnection.ontrack = null;
        peerConnection.onicecandidate = null;
        peerConnection.close();
    }

    peerConnections.delete(peerSocketId);
    peerUserIds.delete(peerSocketId);
    pendingIceCandidates.delete(peerSocketId);
    voicePeers.delete(peerSocketId);

    const audio = remoteAudioElements.get(peerSocketId);

    if (audio) {
        audio.pause();
        audio.srcObject = null;
        audio.remove();
    }

    remoteAudioElements.delete(peerSocketId);
    applyRemoteAudioVolume();
}

// ปิดการเชื่อมต่อเสียงทั้งหมดและหยุดไมโครโฟนในเครื่อง
function stopLocalVoice() {
    for (const peerSocketId of [...peerConnections.keys()]) {
        removePeerConnection(peerSocketId);
    }

    pendingVoiceSignals.length = 0;
    pendingIceCandidates.clear();
    voicePeers.clear();

    if (localAudioStream) {
        localAudioStream.getTracks().forEach((track) => track.stop());
        localAudioStream = null;
    }
}

// ------------------------------
// แสดงรายชื่อสมาชิก
// ------------------------------

// สร้างรายการสมาชิกหรือการ์ดสมาชิกบนเวที พร้อมปุ่มควบคุมที่เกี่ยวข้อง
function createMemberRow(member, index, inStage = false) {
    const memberId = getMemberId(member, index);
    const memberName = getMemberName(member);

    const isCurrentUser =
        currentUserId !== "" && memberId === currentUserId;

    const row = document.createElement(inStage ? "div" : "li");
    row.className = inStage ? "stage-member" : "member-row";
    row.dataset.memberId = memberId;

    row.appendChild(createAvatar(member, memberName));

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = memberName;

    row.appendChild(name);

    if (!isCurrentUser && !inStage) {
        row.title = "คลิกขวาที่รูปหรือชื่อเพื่อปรับเสียงสมาชิกคนนี้";

        // เปิดเมนูปรับเสียงเมื่อคลิกขวาที่สมาชิก
        row.addEventListener("contextmenu", (event) => {
            event.preventDefault();
            event.stopPropagation();

            openMemberVolumeMenu(
                memberId,
                memberName,
                event.clientX,
                event.clientY
            );
        });
    }

    if (inStage) {
        row.appendChild(createMicStatus(memberId, memberName));
        return row;
    }

    if (!isCurrentUser) {
        const muteButton = document.createElement("button");
        muteButton.type = "button";
        muteButton.className = "member-mute-button";

        const isMutedLocally = mutedMemberIds.has(memberId);

        muteButton.classList.toggle("is-muted", isMutedLocally);
        muteButton.setAttribute("aria-pressed", String(isMutedLocally));

        muteButton.setAttribute(
            "aria-label",
            isMutedLocally
                ? `เปิดเสียง ${memberName}`
                : `ปิดเสียง ${memberName}`
        );

        muteButton.title = isMutedLocally
            ? "เปิดเสียงสมาชิกคนนี้"
            : "ปิดเสียงสมาชิกคนนี้";

        muteButton.appendChild(createMicIcon(isMutedLocally));

        const muteLabel = document.createElement("span");
        muteLabel.className = "member-mute-label";
        muteLabel.textContent = isMutedLocally ? "Unmute" : "Mute";
        muteButton.appendChild(muteLabel);

        // สลับการปิดเสียงเฉพาะฝั่งผู้ใช้สำหรับสมาชิกที่เลือก
        muteButton.addEventListener("click", () => {
            if (mutedMemberIds.has(memberId)) {
                mutedMemberIds.delete(memberId);
            } else {
                mutedMemberIds.add(memberId);
            }

            applyRemoteAudioVolume();
            renderMembers(currentMembers);
        });

        row.appendChild(muteButton);
    }

    return row;
}

// วาดรายชื่อสมาชิกและสมาชิกบนเวที พร้อมอัปเดตจำนวนคนในห้อง
function renderMembers(members) {
    currentMembers = Array.isArray(members) ? members : [];

    membersListElement.replaceChildren();
    memberStageElement.replaceChildren();

    // จัดให้ผู้ใช้ปัจจุบันอยู่ลำดับแรกในรายชื่อ
    const sortedMembers = [...currentMembers].sort((a, b) => {
        const aId = getMemberId(a, 0);
        const bId = getMemberId(b, 0);

        if (aId === currentUserId) return -1;
        if (bId === currentUserId) return 1;
        return 0;
    });

    // เพิ่มสมาชิกทุกคนลงในรายการสมาชิก
    sortedMembers.forEach((member, index) => {
        membersListElement.appendChild(
            createMemberRow(member, index, false)
        );
    });

    // แสดงสมาชิกทุกคนบนพื้นที่เวที
    currentMembers.forEach((member, index) => {
        memberStageElement.appendChild(
            createMemberRow(member, index, true)
        );
    });

    memberCountElement.textContent =
        `${currentMembers.length}/${roomMaxMembers}`;
}

// ------------------------------
// อัปเดตสถานะไมโครโฟน
// ------------------------------

// บันทึกสถานะไมโครโฟนของสมาชิกและวาดข้อมูลบนหน้าใหม่
function updateMemberMicState(userId, isMuted) {
    if (!userId || typeof isMuted !== "boolean") {
        return;
    }

    const normalizedUserId = String(userId);

    micStates.set(normalizedUserId, isMuted);

    if (normalizedUserId === currentUserId) {
        isSelfMicMuted = isMuted;
        updateSelfMicButton();
    }

    renderMembers(currentMembers);
}

// ------------------------------
// สมาชิกออนไลน์
// ------------------------------

// รับรายชื่อสมาชิกออนไลน์ของห้องและล้างข้อมูลของสมาชิกที่ออกไปแล้ว
function updateOnlineMembers(data) {
    if (!data || data.roomId !== roomId) {
        return;
    }

    const members = Array.isArray(data.members) ? data.members : [];

    if (Number(data.maxMembers) > 0) {
        roomMaxMembers = Number(data.maxMembers);
    }

    const onlineIds = new Set(
        members.map((member, index) => getMemberId(member, index))
    );

    for (const userId of micStates.keys()) {
        if (!onlineIds.has(userId)) {
            micStates.delete(userId);
        }
    }

    for (const userId of mutedMemberIds) {
        if (!onlineIds.has(userId)) {
            mutedMemberIds.delete(userId);
        }
    }

    for (const userId of memberVolumes.keys()) {
        if (!onlineIds.has(userId)) {
            memberVolumes.delete(userId);
        }
    }

    renderMembers(members);

    memberCountElement.textContent =
        `${data.memberCount ?? members.length}/${roomMaxMembers}`;
}

// ------------------------------
// หน้าต่างป๊อปอัป
// ------------------------------

// ปิดหน้าต่างป๊อปอัปทั้งหมดและรีเซ็ตสถานะปุ่ม
function closePopups() {
    membersPopup.hidden = true;
    settingsPopup.hidden = true;
    membersButton.classList.remove("is-active");
    settingsButton.classList.remove("is-active");
    membersButton.setAttribute("aria-expanded", "false");
    settingsButton.setAttribute("aria-expanded", "false");
}

// สลับเปิดหรือปิดหน้าต่างรายชื่อสมาชิก
membersButton.addEventListener("click", () => {
    const shouldOpen = membersPopup.hidden;
    closePopups();

    if (shouldOpen) {
        membersPopup.hidden = false;
        membersButton.classList.add("is-active");
        membersButton.setAttribute("aria-expanded", "true");
    }
});

// สลับเปิดหรือปิดหน้าต่างตั้งค่า
settingsButton.addEventListener("click", () => {
    const shouldOpen = settingsPopup.hidden;
    closePopups();

    if (shouldOpen) {
        settingsPopup.hidden = false;
        settingsButton.classList.add("is-active");
        settingsButton.setAttribute("aria-expanded", "true");
    }
});

// ปิดหน้าต่างป๊อปอัปเมื่อคลิกนอกหน้าต่างและปุ่มควบคุม
document.addEventListener("click", (event) => {
    const clickedInsideMembers =
        membersPopup.contains(event.target) ||
        membersButton.contains(event.target);

    const clickedInsideSettings =
        settingsPopup.contains(event.target) ||
        settingsButton.contains(event.target);

    if (!clickedInsideMembers && !clickedInsideSettings) {
        closePopups();
    }
});

// ------------------------------
// แผงแชต
// ------------------------------

// สลับการแสดงแผงแชตและอัปเดตสถานะปุ่ม
chatToggle.addEventListener("click", () => {
    isChatOpen = !isChatOpen;
    chatPanel.hidden = !isChatOpen;
    chatToggle.setAttribute("aria-expanded", String(isChatOpen));

    chatChevron.style.transform = isChatOpen
        ? "rotate(0deg)"
        : "rotate(180deg)";
});

// ------------------------------
// การเชื่อมต่อ Socket.IO
// ------------------------------

// เชื่อมต่อ Socket.IO และลงทะเบียนตัวจัดการเหตุการณ์ของห้องและเสียง
function connectSocket() {
    if (typeof io !== "function") {
        messageElement.textContent =
            "ไม่พบ Socket.IO client กรุณาตรวจสอบ script ใน room.html";
        return;
    }

    socket = io();

    // เข้าร่วมห้องอีกครั้งเมื่อเชื่อมต่อ Socket.IO สำเร็จ
    socket.on("connect", () => {
        if (isLeavingRoom) {
            return;
        }

        hasJoinedVoice = false;
        socket.emit("joinRoom", roomId);
    });

    socket.on("roomMembers", updateOnlineMembers);

    // เริ่มเข้าร่วมห้องเสียงหลังเซิร์ฟเวอร์ยืนยันการเข้าห้อง
    socket.on("joinedRoom", (data) => {
        if (data?.roomId && data.roomId !== roomId) {
            return;
        }

        if (!hasJoinedVoice && !isLeavingRoom) {
            hasJoinedVoice = true;
            socket.emit("voiceJoin");
        }
    });

    // แสดงข้อผิดพลาดเมื่อไม่สามารถเข้าห้องได้
    socket.on("joinRoomError", (data) => {
        messageElement.textContent =
            data?.message || "ไม่สามารถเข้าห้องได้";
    });

    // แสดงและบันทึกข้อผิดพลาดที่เกี่ยวกับระบบเสียง
    socket.on("voiceError", (data) => {
        messageElement.textContent =
            data?.message || "เกิดข้อผิดพลาดในระบบไมค์";

        console.error("Voice Socket Error:", data);
    });

    // บันทึกข้อมูลสมาชิกในห้องเสียงและเริ่มเชื่อมต่อกับสมาชิกเหล่านั้น
    socket.on("voicePeers", (data) => {
        if (data?.roomId && data.roomId !== roomId) {
            return;
        }

        // จัดเก็บข้อมูลของสมาชิกเสียงแต่ละคนที่ได้รับจากเซิร์ฟเวอร์
        (data?.peers || []).forEach((peer) => {
            if (!peer.socketId) {
                return;
            }

            voicePeers.set(peer.socketId, peer);

            if (peer.userId) {
                updateMemberMicState(
                    peer.userId,
                    peer.muted === true
                );
            }
        });

        if (localAudioStream && !isLeavingRoom) {
            for (const [peerSocketId, peer] of voicePeers.entries()) {
                createOfferIfNeeded(peerSocketId, peer.userId);
            }
        }
    });

    // เพิ่มสมาชิกที่เพิ่งเข้าห้องเสียงและเริ่มเชื่อมต่อกับสมาชิกนั้น
    socket.on("voiceUserJoined", (data) => {
        if (!data?.socketId || isLeavingRoom) {
            return;
        }

        voicePeers.set(data.socketId, data);

        if (data.userId) {
            updateMemberMicState(
                data.userId,
                data.muted === true
            );
        }

        if (localAudioStream) {
            createOfferIfNeeded(data.socketId, data.userId);
        }
    });

    socket.on("voiceUserMicState", (data) => {
        updateMemberMicState(data.userId, data.muted);
    });

    // ล้างการเชื่อมต่อและสถานะของสมาชิกที่ออกจากห้องเสียง
    socket.on("voiceUserLeft", (data) => {
        if (data?.socketId) {
            removePeerConnection(data.socketId);
        }

        if (data?.userId) {
            micStates.delete(String(data.userId));
            renderMembers(currentMembers);
        }
    });

    // เปิดไมโครโฟนเมื่อเซิร์ฟเวอร์ยืนยันการเข้าร่วมห้องเสียง
    socket.on("voiceJoined", async () => {
        if (isLeavingRoom) {
            return;
        }

        console.log("Joined voice chat");
        await startLocalVoice();
    });

    socket.on("voiceSignal", handleVoiceSignal);

    // หยุดเสียงในเครื่องและรีเซ็ตสถานะเมื่อ Socket ขาดการเชื่อมต่อ
    socket.on("disconnect", () => {
        hasJoinedVoice = false;
        stopLocalVoice();
    });

    // แจ้งผู้ใช้และบันทึกข้อผิดพลาดเมื่อเชื่อมต่อ Socket ไม่สำเร็จ
    socket.on("connect_error", (error) => {
        messageElement.textContent =
            "เชื่อมต่อระบบห้องแบบ real-time ไม่สำเร็จ";

        console.error("Socket connection error:", error);
    });
}

// ------------------------------
// โหลดรายละเอียดห้อง
// ------------------------------

// โหลดข้อมูลห้องจากเซิร์ฟเวอร์แล้วแสดงชื่อ จำนวนสมาชิก และสมาชิกในห้อง
async function loadRoom() {
    try {
        const response = await fetch(
            `/rooms/${encodeURIComponent(roomId)}`,
            {
                method: "GET",
                credentials: "same-origin"
            }
        );

        // ใช้วัตถุว่างแทนเมื่อเนื้อหาตอบกลับไม่ใช่ JSON ที่อ่านได้
        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(result.message || "Could not load this room.");
        }

        const room = result.room || result;

        currentUserId = String(
            result.currentUserId ||
            room.currentUserId ||
            result.userId ||
            ""
        );

        console.log("CURRENT USER ID:", currentUserId);

        // แสดงรหัสสมาชิกเพื่อช่วยตรวจสอบข้อมูลที่โหลดจากเซิร์ฟเวอร์
        console.log(
            "MEMBER IDS:",
            (room.members || []).map((member, index) =>
                getMemberId(member, index)
            )
        );

        roomNameElement.textContent = room.roomName || "Unnamed Room";

        const members = room.members || [];

        roomMaxMembers = Number(room.maxMembers) || 8;

        renderMembers(members);

        memberCountElement.textContent =
            `${room.memberCount ?? members.length}/${roomMaxMembers}`;
    } catch (error) {
        roomNameElement.textContent = "Unable to load room";
        messageElement.textContent = error.message;
    }
}

// ------------------------------
// ข้อความแชต
// ------------------------------

// สร้างและแสดงข้อความแชต โดยป้องกันข้อความซ้ำและคงตำแหน่งเลื่อนเดิม
function displayChatMessage(message) {
    if (!message) {
        return;
    }

    const messageId = message._id || message.id;

    if (!messageId || displayedMessageIds.has(String(messageId))) {
        return;
    }

    displayedMessageIds.add(String(messageId));

    const shouldScroll =
        chatMessagesElement.scrollHeight -
        chatMessagesElement.scrollTop -
        chatMessagesElement.clientHeight < 60;

    const chatMessageElement = document.createElement("p");
    chatMessageElement.className = "chat-message";

    const senderElement = document.createElement("span");
    senderElement.className = "chat-sender";

    senderElement.textContent =
        message.sender?.displayName ||
        message.sender?.username ||
        message.displayName ||
        "Member";

    const timeElement = document.createElement("span");
    timeElement.className = "chat-time";

    if (message.createdAt) {
        timeElement.textContent = new Date(message.createdAt).toLocaleTimeString(
            [],
            { hour: "2-digit", minute: "2-digit" }
        );
    }

    const contentElement = document.createElement("div");
    contentElement.textContent = message.content || message.message || "";

    chatMessageElement.append(
        senderElement,
        timeElement,
        contentElement
    );

    chatMessagesElement.appendChild(chatMessageElement);

    if (shouldScroll) {
        chatMessagesElement.scrollTop = chatMessagesElement.scrollHeight;
    }
}

// ดึงประวัติข้อความจากเซิร์ฟเวอร์และแสดงข้อความที่ยังไม่เคยแสดง
async function loadMessages() {
    if (isLoadingMessages || isLeavingRoom) {
        return;
    }

    isLoadingMessages = true;

    try {
        const response = await fetch(
            `/rooms/${encodeURIComponent(roomId)}/messages`,
            {
                method: "GET",
                credentials: "same-origin"
            }
        );

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(result.message || "Could not load chat messages.");
        }

        (result.messages || []).forEach(displayChatMessage);
    } catch (error) {
        if (!isLeavingRoom) {
            messageElement.textContent = error.message;
        }
    } finally {
        isLoadingMessages = false;
    }
}

// ตรวจสอบและส่งข้อความใหม่ จากนั้นล้างช่องกรอกเมื่อส่งสำเร็จ
chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (isLeavingRoom) {
        return;
    }

    const content = chatInput.value.trim();

    if (!content) {
        return;
    }

    sendButton.disabled = true;

    try {
        const response = await fetch(
            `/rooms/${encodeURIComponent(roomId)}/messages`,
            {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ content })
            }
        );

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(result.message || "Could not send message.");
        }

        displayChatMessage(result.message);
        chatInput.value = "";
        chatInput.focus();
        messageElement.textContent = "";
    } catch (error) {
        messageElement.textContent = error.message;
    } finally {
        sendButton.disabled = false;
    }
});

// ------------------------------
// ออกจากห้อง
// ------------------------------

// แจ้งเซิร์ฟเวอร์ให้ออกจากห้อง หยุดเสียง และกลับไปยังหน้าล็อบบี้
async function leaveRoomAndGoLobby() {
    // ป้องกันการออกจากห้องซ้ำจากปุ่มออกและปุ่มย้อนกลับ
    if (isLeavingRoom) {
        return;
    }

    isLeavingRoom = true;

    if (leaveButton) {
        leaveButton.disabled = true;
    }

    if (chatPolling) {
        clearInterval(chatPolling);
        chatPolling = null;
    }

    // แจ้ง Socket.IO ว่าออกจากห้องเสียงและห้อง
    if (socket && socket.connected) {
        socket.emit("voiceLeave");
        socket.emit("leaveRoom", roomId);
    }

    stopLocalVoice();

    try {
        const response = await fetch(
            `/rooms/${encodeURIComponent(roomId)}/leave`,
            {
                method: "POST",
                credentials: "same-origin",
                keepalive: true
            }
        );

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(result.message || "Could not leave room.");
        }
    } catch (error) {
        console.error("Leave room failed:", error);
    } finally {
        if (socket) {
            socket.disconnect();
        }

        window.location.replace("/lobby");
    }
}

// แสดงสถานะกำลังออกจากห้องและเริ่มกระบวนการออกจากห้อง
leaveButton.addEventListener("click", () => {
    messageElement.textContent = "Leaving room...";
    leaveRoomAndGoLobby();
});

// ------------------------------
// จัดการปุ่มย้อนกลับของเบราว์เซอร์
// ------------------------------

const currentRoomUrl = window.location.href;

// เพิ่มรายการประวัติเพื่อดักการกดปุ่มย้อนกลับ
history.pushState(
    { roomPage: true },
    "",
    currentRoomUrl
);

// ออกจากห้องและกลับไปล็อบบี้เมื่อผู้ใช้กดย้อนกลับของเบราว์เซอร์
window.addEventListener("popstate", () => {
    if (isLeavingRoom) {
        return;
    }

    // เพิ่มรายการประวัติกลับไว้ระหว่างรอคำขอออกจากห้อง
    history.pushState(
        { roomPage: true },
        "",
        currentRoomUrl
    );

    leaveRoomAndGoLobby();
});

// ------------------------------
// จัดการการนำทางหน้าเว็บใน Safari
// ------------------------------

// หยุดการทำงานและแจ้งเซิร์ฟเวอร์เมื่อหน้าเว็บกำลังถูกซ่อนหรือปิด
window.addEventListener("pagehide", () => {
    if (isLeavingRoom) {
        return;
    }

    isLeavingRoom = true;

    if (chatPolling) {
        clearInterval(chatPolling);
        chatPolling = null;
    }

    stopLocalVoice();

    // ส่งคำขอออกจากห้องระหว่างเปลี่ยนหน้า แม้ Safari กำลังซ่อนหน้าเว็บ
    fetch(`/rooms/${encodeURIComponent(roomId)}/leave`, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true
    }).catch((error) => {
        console.error("Leave room on pagehide failed:", error);
    });

    if (socket) {
        socket.disconnect();
    }
});

// ------------------------------
// เริ่มต้น
// ------------------------------

updateSelfMicButton();
connectSocket();
loadRoom();
loadMessages();

chatPolling = setInterval(loadMessages, 2000);