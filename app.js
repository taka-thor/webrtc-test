// === ここをあなたの環境に合わせて調整できます =====================
// ※ 既に構築した STUN/TURN を使う設定（テスト用ユーザー）
//   - STUN: Google
//   - TURN: あなたの coturn（認証あり）
const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "turn:turn.turn-kt.com:3478", username: "testuser", credential: "testpass" },
];
// ===================================================================

const els = {
  localAudio: document.getElementById("localAudio"),
  remoteAudio: document.getElementById("remoteAudio"),
  btnInit: document.getElementById("btnInit"),
  initStatus: document.getElementById("initStatus"),
  btnCreateOffer: document.getElementById("btnCreateOffer"),
  offerOut: document.getElementById("offerOut"),
  offerIn: document.getElementById("offerIn"),
  btnSetRemoteAndCreateAnswer: document.getElementById("btnSetRemoteAndCreateAnswer"),
  answerOut: document.getElementById("answerOut"),
  answerIn: document.getElementById("answerIn"),
  btnSetAnswer: document.getElementById("btnSetAnswer"),
  iceLog: document.getElementById("iceLog"),
  pcState: document.getElementById("pcState"),
  iceState: document.getElementById("iceState"),
  sigState: document.getElementById("sigState"),
  btnHangup: document.getElementById("btnHangup"),
};

let pc;
let localStream;

// ログ補助
function log(line) {
  els.iceLog.value += `${new Date().toLocaleTimeString()}  ${line}\n`;
  els.iceLog.scrollTop = els.iceLog.scrollHeight;
}
function setStates() {
  if (!pc) return;
  els.pcState.textContent = pc.connectionState || "-";
  els.iceState.textContent = pc.iceGatheringState || "-";
  els.sigState.textContent = pc.signalingState || "-";
}

function createPeer() {
  pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

  // 受信トラック
  pc.ontrack = (ev) => {
    const [stream] = ev.streams;
    els.remoteAudio.srcObject = stream;
    log("ontrack: remote stream attached");
  };

  // ICE 状態
  pc.onicecandidate = (ev) => {
    if (ev.candidate) {
      log(`ICE candidate: ${ev.candidate.type || "candidate"}`);
    } else {
      log("ICE gathering complete");
    }
    setStates();
  };
  pc.onicegatheringstatechange = () => {
    log(`iceGatheringState: ${pc.iceGatheringState}`);
    setStates();
  };
  pc.onconnectionstatechange = () => {
    log(`connectionState: ${pc.connectionState}`);
    setStates();
  };
  pc.onsignalingstatechange = () => {
    log(`signalingState: ${pc.signalingState}`);
    setStates();
  };

  // ローカルの音声トラックを追加
  if (localStream) {
    for (const t of localStream.getTracks()) {
      pc.addTrack(t, localStream);
    }
  }
}

async function init() {
  try {
    els.initStatus.textContent = "マイク許可リクエスト中...";
    // iOS はユーザー操作（ボタン押下）後でないと許可ダイアログが出ない
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    els.localAudio.srcObject = localStream;
    els.initStatus.innerHTML = '<span class="ok">初期化OK（マイク取得済み）</span>';

    createPeer();
    els.btnCreateOffer.disabled = false;
    els.btnSetRemoteAndCreateAnswer.disabled = false; // どちら側でも押せるように
    els.btnHangup.disabled = false;
  } catch (e) {
    els.initStatus.innerHTML = `<span class="bad">初期化失敗: ${e.message}</span>`;
  }
}

async function createOffer() {
  if (!pc) createPeer();
  const offer = await pc.createOffer({ offerToReceiveAudio: true });
  await pc.setLocalDescription(offer);
  log("Offer 作成→LocalDescription 設定 完了");
  els.offerOut.value = JSON.stringify(pc.localDescription);
}

async function setRemoteAndCreateAnswer() {
  if (!pc) createPeer();
  // 相手の Offer を読み込み
  const sdpText = els.offerIn.value.trim();
  if (!sdpText) return alert("相手の Offer SDP を貼り付けてください。");

  const offer = JSON.parse(sdpText);
  await pc.setRemoteDescription(new RTCSessionDescription(offer));
  log("相手の Offer を RemoteDescription に設定");

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  log("Answer 作成→LocalDescription 設定 完了");
  els.answerOut.value = JSON.stringify(pc.localDescription);
}

async function setAnswer() {
  // 最初に Offer を作成した側が、相手から来た Answer を設定
  const sdpText = els.answerIn.value.trim();
  if (!sdpText) return alert("相手の Answer SDP を貼り付けてください。");

  const answer = JSON.parse(sdpText);
  await pc.setRemoteDescription(new RTCSessionDescription(answer));
  log("相手の Answer を RemoteDescription に設定");
}

function hangup() {
  if (pc) {
    pc.getSenders().forEach(s => { try { s.track && s.track.stop(); } catch(_){} });
    pc.close();
    pc = null;
    log("PeerConnection をクローズしました。再初期化で再接続可。");
  }
  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
    localStream = null;
  }
  els.btnCreateOffer.disabled = true;
  els.btnSetRemoteAndCreateAnswer.disabled = true;
  els.btnSetAnswer.disabled = true;
  els.btnHangup.disabled = true;
  els.initStatus.textContent = "";
  els.pcState.textContent = els.iceState.textContent = els.sigState.textContent = "-";
}

els.btnInit.addEventListener("click", init);
els.btnCreateOffer.addEventListener("click", async () => {
  await createOffer();
  // 最初に Offer を作った側は、相手から Answer をもらって貼るまでこのボタンを使い続ける。
  els.btnSetAnswer.disabled = false;
});
els.btnSetRemoteAndCreateAnswer.addEventListener("click", setRemoteAndCreateAnswer);
els.btnSetAnswer.addEventListener("click", setAnswer);
els.btnHangup.addEventListener("click", hangup);
