# Web Dashboards

React-based diagnostic dashboards. These are standalone `.jsx` components that can be dropped into any React project.

## Tools

- **lte-link-quality.jsx** - Real-time link quality charts with HTTP timing
- **multicast-verifier.jsx** - Guided multicast diagnostic checklist

## Dependencies

- React
- Recharts (for lte-link-quality.jsx charts)

## Usage

These are React components meant to be integrated into a Vite or Create React App project.

### Quick Setup with Vite

```bash
npm create vite@latest link-quality-app -- --template react
cd link-quality-app
npm install recharts
# Copy the .jsx file into src/
npm run dev
```

See the main README for detailed setup instructions.
