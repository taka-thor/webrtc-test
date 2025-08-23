// app.js
(() => {
  // ===== DOM =====
  const el = (id) => document.getElementById(id);
  const localAudio = el("localAudio");
  const remoteAudio = el("remoteAudio");
  const btnInit = el("btnInit");
  const btnCreateOffer = el("btnCreateOffer");
  const btnSetRemoteAndCreateAnswer = el("btnSetRemoteAndCreateAnswer");
  const btnSetAnswer = el("btnSetAnswer");
  const btnHangup = el("btnHangup");
  const offerOut = el("offerOut");
  const offerIn = el("offerIn");
  const answerOut = el("answerOut");
  const answerIn = el("answerIn");
  const iceLog = el("iceLog");
  const pcState = el("pcState");
  const iceState = el("iceState");
  const sigState = el("sigState");
  const initStatus = el("initStatus");

  // ===== State =====
  let pc = null;
  let localStream = null;
  let remoteStream = null;

const iceServers = [
  // STUN（任意）
  { urls: "stun:stun.l.google.com:19302" },

  // TURN（UDP/TCP 3478 と TLS 5349 を同じ資格情報で）
  {
    urls: [
      "turn:turn.turn-kt.com:3478",  // 平文 UDP/TCP
    //   "turns:turn.turn-kt.com:5349" // TLS
    ],
    username: "testuser",
    credential: "testpass"
  },
];


  // ===== Helpers =====
  const log = (msg) => {
    const t = new Date().toLocaleTimeString();
    iceLog.value += `[${t}] ${msg}\n`;
    iceLog.scrollTop = iceLog.scrollHeight;
  };

  const setUi = (state) => {
    // state: idle | inited | offered | answering | answered | waiting_answer | connected | closed
    const S = {
      idle:    [true,  true,  false, false, false],
      inited:  [false, true,  true,  false, false],
      offered: [false, false, false, true,  true],
      waiting_answer: [false, false, false, true,  true],
      answering: [false, false, false, false, true],
      answered: [false, false, false, false, true],
      connected:[false, false, false, false, true],
      closed:  [false, false, false, false, false],
    };
    const [initE, createOfferE, setRemoteCreateAnsE, setAnswerE, hangupE] = S[state] || S.idle;
    btnInit.disabled = !initE;
    btnCreateOffer.disabled = !createOfferE;
    btnSetRemoteAndCreateAnswer.disabled = !setRemoteCreateAnsE;
    btnSetAnswer.disabled = !setAnswerE;
    btnHangup.disabled = !hangupE;
  };

  const updateStates = () => {
    if (!pc) {
      pcState.textContent = "-";
      iceState.textContent = "-";
      sigState.textContent = "-";
      return;
    }
    pcState.textContent = pc.connectionState;
    iceState.textContent = pc.iceGatheringState;
    sigState.textContent = pc.signalingState;
  };

  const waitIceComplete = (peer) =>
    new Promise((resolve) => {
      if (peer.iceGatheringState === "complete") return resolve();
      const onChange = () => {
        updateStates();
        if (peer.iceGatheringState === "complete") {
          peer.removeEventListener("icegatheringstatechange", onChange);
          resolve();
        }
      };
      peer.addEventListener("icegatheringstatechange", onChange);
    });

  const parseDesc = (text, expectedType) => {
    // JSON({type,sdp}) でも SDP生文字列でもOK
    try {
      const obj = JSON.parse(text);
      if (obj && obj.type && obj.sdp) return obj;
    } catch (_) {}
    return { type: expectedType, sdp: text };
  };

  const createPc = () => {
    pc = new RTCPeerConnection({
      iceServers,
      bundlePolicy: "balanced",
    });

    // 状態表示
    pc.addEventListener("connectionstatechange", () => {
      updateStates();
      log(`connectionState: ${pc.connectionState}`);
    });
    pc.addEventListener("signalingstatechange", () => {
      updateStates();
      log(`signalingState: ${pc.signalingState}`);
    });
    pc.addEventListener("icegatheringstatechange", () => {
      updateStates();
      log(`iceGatheringState: ${pc.iceGatheringState}`);
    });
    pc.addEventListener("iceconnectionstatechange", () => {
      log(`iceConnectionState: ${pc.iceConnectionState}`);
    });
    pc.addEventListener("icecandidate", (e) => {
      if (e.candidate) {
        // typ を抽出（host/srflx/relay）
        const m = / typ (\w+)/.exec(e.candidate.candidate);
        log(`ICE candidate: ${m ? m[1] : "unknown"}`);
      } else {
        log("ICE gathering complete");
      }
    });

    // 受信ストリーム
    remoteStream = new MediaStream();
    remoteAudio.srcObject = remoteStream;
    pc.addEventListener("track", (ev) => {
      remoteStream.addTrack(ev.track);
      // 自動再生が拒否されたら手動再生を促す
      remoteAudio.play().catch(() => {
        log("リモート音声の自動再生がブロックされました。オーディオを一度タップしてください。");
      });
      log("ontrack: remote stream attached");
    });

    // ローカルトラック追加
    localStream.getTracks().forEach((t) => pc.addTrack(t, localStream));

    updateStates();
    return pc;
  };

  // ===== Button Handlers =====
  btnInit.addEventListener("click", async () => {
    initStatus.textContent = "";
    try {
      // iOS 対策：ユーザー操作後に取得
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localAudio.srcObject = localStream;
      localAudio.muted = true; // 自分の声のループ防止
      log("マイク取得に成功");
      createPc();
      setUi("inited");
      initStatus.textContent = "初期化OK";
      initStatus.className = "small ok";
    } catch (e) {
      console.error(e);
      initStatus.textContent = `初期化失敗: ${e.message}`;
      initStatus.className = "small bad";
    }
  });

  btnCreateOffer.addEventListener("click", async () => {
    if (!pc) return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      log("Offer 作成→LocalDescription 設定 完了");
      updateStates();
      await waitIceComplete(pc);
      offerOut.value = JSON.stringify(pc.localDescription);
      setUi("waiting_answer");
    } catch (e) {
      console.error(e);
      log(`Offer 作成エラー: ${e.message}`);
    }
  });

  btnSetRemoteAndCreateAnswer.addEventListener("click", async () => {
    if (!pc) return;
    try {
      const desc = parseDesc(offerIn.value.trim(), "offer");
      await pc.setRemoteDescription(desc);
      log("相手の Offer を RemoteDescription に設定");
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      log("Answer 作成→LocalDescription 設定 完了");
      updateStates();
      await waitIceComplete(pc);
      answerOut.value = JSON.stringify(pc.localDescription);
      setUi("answered");
    } catch (e) {
      console.error(e);
      log(`Answer 作成エラー: ${e.message}`);
    }
  });

  btnSetAnswer.addEventListener("click", async () => {
    if (!pc) return;
    try {
      const desc = parseDesc(answerIn.value.trim(), "answer");
      await pc.setRemoteDescription(desc);
      log("相手の Answer を RemoteDescription に設定");
      setUi("connected"); // 実際の接続状態は connectionState で更新
    } catch (e) {
      console.error(e);
      log(`Answer 設定エラー: ${e.message}`);
    }
  });

  btnHangup.addEventListener("click", () => {
    try {
      if (pc) {
        pc.getSenders().forEach((s) => s.track && s.track.stop());
        pc.close();
      }
    } catch (_) {}
    pc = null;
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
    }
    if (remoteStream) {
      remoteStream.getTracks().forEach((t) => t.stop());
      remoteStream = null;
    }
    offerOut.value = "";
    offerIn.value = "";
    answerOut.value = "";
    answerIn.value = "";
    updateStates();
    setUi("idle");
    log("PeerConnection をクローズしました。再初期化で再接続可。");
  });

  // 初期UI
  setUi("idle");
  updateStates();
})();
