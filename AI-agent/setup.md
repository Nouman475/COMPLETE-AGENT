# KiroTell Setup Guide

## Quick Start

1. **Install Dependencies** ✅ (Already done)
   ```bash
   npm install
   ```

2. **Configure Environment**
   - Copy `.env.example` to `.env`
   - Update the following values in `.env`:
     ```
     PBX_IP=your_yeastar_pbx_ip
     EXT=your_extension_number
     PWD=your_extension_password
     LOCAL_IP=your_local_machine_ip
     OPENAI_API_KEY=your_openai_api_key
     ```

3. **Install and Configure Drachtio Server**
   
   **Option A: Docker (Recommended)**
   ```bash
   docker run -d --name drachtio -p 9022:9022 drachtio/drachtio-server:latest drachtio --contact "sip:*;transport=udp" --loglevel info --sofia-loglevel 3
   ```
   
   **Option B: Native Installation**
   - Download from: https://github.com/drachtio/drachtio-server
   - Follow installation instructions for your OS
   - Configure with secret "cypress" on port 9022

4. **Test the Setup**
   ```bash
   npm start
   ```

## Next Steps

### 1. Verify Drachtio Connection
Look for: `Connected to Drachtio server at 127.0.0.1:9022`

### 2. Check SIP Registration
Look for: `Registration successful`

### 3. Test Incoming Calls
- Make a call to your configured extension
- Check logs for: `Incoming INVITE from: ...`

## Troubleshooting

### Common Issues

**Registration Fails:**
- Verify PBX IP and credentials
- Check network connectivity to PBX
- Ensure extension is not already registered elsewhere

**Drachtio Connection Error:**
- Make sure Drachtio server is running
- Check port 9022 is accessible
- Verify secret matches configuration

**Audio Issues:**
- Check RTP port range (20000-20100) is open
- Verify local IP is correctly set
- Monitor OpenAI WebSocket connection

### Development Tips

1. **Enable Debug Logging:**
   Add to your `.env`:
   ```
   DEBUG=drachtio*
   ```

2. **Test OpenAI Connection:**
   Verify your API key has Realtime API access

3. **Monitor Network Traffic:**
   Use Wireshark to debug SIP/RTP issues

## Architecture Overview

```
[Caller] → [Yeastar PBX] → [KiroTell] → [OpenAI Realtime API]
                ↓              ↓              ↓
            SIP/RTP        WebRTC/WS      AI Response
```

The system handles:
- SIP registration and call signaling
- RTP audio stream processing
- G.711 ↔ PCM16 audio conversion
- Real-time AI conversation via OpenAI

Ready to start? Run `npm start` and make a test call!