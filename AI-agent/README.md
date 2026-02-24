# KiroTell - SIP to OpenAI Realtime API Bridge

A Node.js SIP User Agent that registers to a Yeastar PBX extension and bridges audio calls to OpenAI's Realtime API.

## Features

- **SIP Registration**: Automatically registers with Yeastar PBX and maintains active status
- **Call Handling**: Accepts incoming calls and establishes RTP audio streams
- **Media Bridge**: Converts between G.711 (PBX) and PCM16 (OpenAI) audio formats
- **AI Integration**: Uses OpenAI Realtime API for intelligent call handling
- **Auto-reconnection**: Maintains registration every 60 seconds

## Prerequisites

1. **Drachtio Server**: Install and configure drachtio server
2. **Yeastar PBX**: Access to PBX with extension credentials
3. **OpenAI API Key**: Valid API key with Realtime API access

## Installation

1. Clone or create the project:
```bash
npm install
```

2. Configure environment variables:
```bash
cp .env.example .env
# Edit .env with your actual values
```

3. Start the application:
```bash
npm start
```

## Configuration

Edit `.env` file with your settings:

### PBX Configuration
- `PBX_IP`: Your Yeastar PBX IP address
- `EXT`: Extension number to register
- `PWD`: Extension password
- `LOCAL_IP`: Your local machine IP

### Drachtio Configuration
- `DRACHTIO_HOST`: Drachtio server host (default: 127.0.0.1)
- `DRACHTIO_PORT`: Drachtio server port (default: 9022)
- `DRACHTIO_SECRET`: Drachtio server secret

### OpenAI Configuration
- `OPENAI_API_KEY`: Your OpenAI API key
- `OPENAI_REALTIME_URL`: OpenAI Realtime API endpoint

## Architecture

```
[Yeastar PBX] <--SIP/RTP--> [KiroTell] <--WebSocket--> [OpenAI Realtime API]
```

### Call Flow

1. **Registration**: KiroTell registers as SIP extension with PBX
2. **Incoming Call**: PBX sends INVITE to KiroTell
3. **Call Accept**: KiroTell responds with 200 OK and SDP
4. **Media Setup**: RTP stream established between PBX and KiroTell
5. **AI Connection**: WebSocket connection to OpenAI Realtime API
6. **Audio Bridge**: 
   - G.711 audio from PBX → PCM16 → OpenAI
   - OpenAI response → PCM16 → G.711 → PBX

## Development

### Running in Development Mode
```bash
npm run dev
```

### Key Components

- **SIP Handling**: Uses `drachtio-srf` for SIP protocol
- **RTP Processing**: Uses `werift` for WebRTC/RTP handling
- **AI Integration**: WebSocket connection to OpenAI
- **Audio Conversion**: G.711 ↔ PCM16 conversion

## Troubleshooting

### Common Issues

1. **Registration Fails**
   - Check PBX IP and credentials
   - Verify network connectivity
   - Check Drachtio server status

2. **No Audio**
   - Verify RTP port range is open
   - Check audio codec compatibility
   - Monitor WebSocket connection to OpenAI

3. **OpenAI Connection Issues**
   - Verify API key is valid
   - Check internet connectivity
   - Monitor WebSocket errors in logs

### Logs

The application provides detailed logging for:
- SIP registration status
- Incoming call handling
- RTP stream setup
- OpenAI API interactions
- Audio processing events

## License

MIT License