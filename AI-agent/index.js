require('dotenv').config();
const Srf = require('drachtio-srf');
const { RTCPeerConnection } = require('werift');
const WebSocket = require('ws');

class KiroTell {
  constructor() {
    this.srf = new Srf();
    this.registrationTimer = null;
    this.activeCalls = new Map();

    // Configuration from environment
    this.config = {
      pbx: {
        ip: process.env.PBX_IP,
        extension: process.env.EXT,
        password: process.env.PWD,
        localIp: process.env.LOCAL_IP
      },
      drachtio: {
        host: process.env.DRACHTIO_HOST || '127.0.0.1',
        port: parseInt(process.env.DRACHTIO_PORT) || 9022,
        secret: process.env.DRACHTIO_SECRET || 'cypress'
      },
      openai: {
        apiKey: process.env.OPENAI_API_KEY,
        realtimeUrl: process.env.OPENAI_REALTIME_URL || 'wss://api.openai.com/v1/realtime'
      },
      rtp: {
        portStart: parseInt(process.env.RTP_PORT_START) || 20000,
        portEnd: parseInt(process.env.RTP_PORT_END) || 20100
      },
      registerInterval: parseInt(process.env.REGISTER_INTERVAL) || 60000
    };
  }

  async initialize() {
    try {
      // Connect to Drachtio server
      await this.connectToSrf();

      // Set up SIP event handlers
      this.setupSipHandlers();

      // Start registration loop
      this.startRegistration();

      console.log('KiroTell initialized successfully');
    } catch (error) {
      console.error('Failed to initialize KiroTell:', error);
      process.exit(1);
    }
  }

  async connectToSrf() {
    return new Promise((resolve, reject) => {
      this.srf.connect(this.config.drachtio);

      this.srf.on('connect', (err, hostport) => {
        if (err) {
          reject(err);
        } else {
          console.log(`Connected to Drachtio server at ${hostport}`);
          resolve();
        }
      });

      this.srf.on('error', (err) => {
        console.error('Drachtio connection error:', err);
      });
    });
  }

  setupSipHandlers() {
    // Handle incoming INVITE requests
    this.srf.invite((req, res) => {
      console.log('Incoming INVITE from:', req.get('From'));
      this.handleIncomingCall(req, res);
    });

    // Handle other SIP methods if needed
    this.srf.on('siprec', (req, res) => {
      console.log('SIPREC request received');
    });
  }

  async handleIncomingCall(req, res) {
    try {
      const callId = req.get('Call-ID');
      console.log(`Handling incoming call: ${callId}`);

      // Create RTP session using werift
      const pc = new RTCPeerConnection();

      // Add audio transceiver
      const transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });

      // Create offer to get local SDP
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      // Extract RTP port from SDP
      const sdpLines = offer.sdp.split('\n');
      const mediaLine = sdpLines.find(line => line.startsWith('m=audio'));
      const rtpPort = mediaLine ? parseInt(mediaLine.split(' ')[1]) : this.config.rtp.portStart;

      // Create SDP for 200 OK response
      const localSdp = this.createSdpResponse(rtpPort);

      // Send 200 OK with SDP
      res.send(200, {
        headers: {
          'Content-Type': 'application/sdp'
        },
        body: localSdp
      });

      // Store call information
      this.activeCalls.set(callId, {
        req,
        res,
        pc,
        rtpPort,
        openaiWs: null
      });

      // Set up media bridge
      await this.setupMediaBridge(callId);

    } catch (error) {
      console.error('Error handling incoming call:', error);
      res.send(500);
    }
  }

  createSdpResponse(rtpPort) {
    const sessionId = Date.now();
    return `v=0
o=- ${sessionId} ${sessionId} IN IP4 ${this.config.pbx.localIp}
s=KiroTell
c=IN IP4 ${this.config.pbx.localIp}
t=0 0
m=audio ${rtpPort} RTP/AVP 0 8
a=rtpmap:0 PCMU/8000
a=rtpmap:8 PCMA/8000
a=sendrecv`;
  }

  async setupMediaBridge(callId) {
    const call = this.activeCalls.get(callId);
    if (!call) return;

    try {
      // Connect to OpenAI Realtime API
      const openaiWs = new WebSocket(this.config.openai.realtimeUrl, {
        headers: {
          'Authorization': `Bearer ${this.config.openai.apiKey}`,
          'OpenAI-Beta': 'realtime=v1'
        }
      });

      call.openaiWs = openaiWs;

      openaiWs.on('open', () => {
        console.log('Connected to OpenAI Realtime API');

        // Configure the session
        openaiWs.send(JSON.stringify({
          type: 'session.update',
          session: {
            modalities: ['text', 'audio'],
            instructions: 'You are a helpful office assistant. Keep responses concise and professional.',
            voice: 'alloy',
            input_audio_format: 'pcm16',
            output_audio_format: 'pcm16',
            input_audio_transcription: {
              model: 'whisper-1'
            }
          }
        }));
      });

      openaiWs.on('message', (data) => {
        this.handleOpenAIMessage(callId, JSON.parse(data.toString()));
      });

      openaiWs.on('error', (error) => {
        console.error('OpenAI WebSocket error:', error);
      });

      openaiWs.on('close', () => {
        console.log('OpenAI WebSocket closed');
      });

      // Set up RTP handling
      this.setupRtpHandling(callId);

    } catch (error) {
      console.error('Error setting up media bridge:', error);
    }
  }

  setupRtpHandling(callId) {
    const call = this.activeCalls.get(callId);
    if (!call) return;

    // Set up RTP packet handling with werift
    call.pc.ontrack = (event) => {
      console.log('Received RTP track');
      const [stream] = event.streams;

      // Handle incoming audio data
      stream.onaddtrack = (trackEvent) => {
        const track = trackEvent.track;

        track.onreceive = (rtpPacket) => {
          // Convert RTP packet to audio data
          const audioData = this.convertRtpToAudio(rtpPacket);

          // Send to OpenAI
          if (call.openaiWs && call.openaiWs.readyState === WebSocket.OPEN) {
            call.openaiWs.send(JSON.stringify({
              type: 'input_audio_buffer.append',
              audio: audioData.toString('base64')
            }));
          }
        };
      };
    };
  }

  convertRtpToAudio(rtpPacket) {
    // Convert G.711 PCMU/PCMA to PCM16
    // This is a simplified conversion - you may need a proper codec library
    const payload = rtpPacket.payload;

    // For G.711 PCMU (μ-law), convert to linear PCM
    // This is a basic implementation - consider using a proper audio codec library
    const pcmData = Buffer.alloc(payload.length * 2);

    for (let i = 0; i < payload.length; i++) {
      // Basic μ-law to linear conversion (simplified)
      const sample = this.mulawToLinear(payload[i]);
      pcmData.writeInt16LE(sample, i * 2);
    }

    return pcmData;
  }

  mulawToLinear(mulaw) {
    // Simplified μ-law to linear conversion
    const BIAS = 0x84;
    const CLIP = 32635;

    mulaw = ~mulaw;
    const sign = (mulaw & 0x80);
    const exponent = (mulaw >> 4) & 0x07;
    const mantissa = mulaw & 0x0F;

    let sample = mantissa << (exponent + 3);
    sample += BIAS;
    if (exponent === 0) sample += BIAS;

    return sign ? -sample : sample;
  }

  handleOpenAIMessage(callId, message) {
    const call = this.activeCalls.get(callId);
    if (!call) return;

    switch (message.type) {
      case 'response.audio.delta':
        // Convert base64 audio back to RTP and send to PBX
        const audioBuffer = Buffer.from(message.delta, 'base64');
        this.sendAudioToPbx(callId, audioBuffer);
        break;

      case 'response.done':
        console.log('OpenAI response completed');
        break;

      case 'error':
        console.error('OpenAI error:', message.error);
        break;

      default:
        console.log('OpenAI message:', message.type);
    }
  }

  sendAudioToPbx(callId, audioBuffer) {
    const call = this.activeCalls.get(callId);
    if (!call) return;

    // Convert PCM16 back to G.711 and send as RTP
    // This would require proper RTP packet construction
    // For now, this is a placeholder for the actual implementation
    console.log(`Sending ${audioBuffer.length} bytes of audio to PBX`);
  }

  startRegistration() {
    // Initial registration
    this.registerExtension();

    // Set up periodic re-registration
    this.registrationTimer = setInterval(() => {
      this.registerExtension();
    }, this.config.registerInterval);
  }

  async registerExtension() {
    const { extension, ip, password, localIp } = this.config.pbx;
    // Use the PBX IP directly as the URI
    const uri = `sip:${ip};transport=tcp`;

    console.log(`📡 Kiro is sending REGISTER to ${ip}...`);

    try {
      const response = await this.srf.request(uri, {
        method: 'REGISTER',
        headers: {
          'Contact': `<sip:${extension}@${localIp}:5060;transport=tcp>`,
          'From': `<sip:${extension}@${ip}>`,
          'To': `<sip:${extension}@${ip}>`,
          'Expires': '3600',
          'User-Agent': 'KiroTell-V1'
        },
        auth: {
          username: extension,
          password: password
        }
      });

      if (response.status === 200) {
        console.log('✅ SUCCESS: Extension 202 is REGISTERED and ONLINE.');
      } else {
        console.log(`⚠️ PBX responded with status: ${response.status}`);
      }
    } catch (err) {
      // If it's a 408 here, it's 100% a NAT/Routing issue in the Docker headers
      console.error(`❌ Registration failed: ${err.message}`);
    }
  }

  cleanup() {
    // Clear registration timer
    if (this.registrationTimer) {
      clearInterval(this.registrationTimer);
    }

    // Close all active calls
    for (const [callId, call] of this.activeCalls) {
      if (call.openaiWs) {
        call.openaiWs.close();
      }
      if (call.pc) {
        call.pc.close();
      }
    }

    // Disconnect from Drachtio safely
    try {
      if (this.srf && this.srf.disconnect) {
        this.srf.disconnect();
      }
    } catch (error) {
      console.log('Drachtio already disconnected');
    }

    console.log('KiroTell cleanup completed');
  }
}

// Initialize and start KiroTell
const kiroTell = new KiroTell();

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('Received SIGINT, shutting down gracefully...');
  kiroTell.cleanup();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('Received SIGTERM, shutting down gracefully...');
  kiroTell.cleanup();
  process.exit(0);
});

// Start the application
kiroTell.initialize().catch((error) => {
  console.error('Failed to start KiroTell:', error);
  process.exit(1);
});

module.exports = KiroTell;