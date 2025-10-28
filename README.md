# kgModeler

A web-based tool for modeling and visualizing RDF (Resource Description Framework) knowledge graphs. This application allows users to define TBox (terminology) components and build ABox (assertions) through an intuitive drag-and-drop interface.

## Features

- **TBox Definition**: Define classes and properties in a structured sidebar
- **ABox Construction**: Build instance data through an interactive canvas
- **Drag-and-Drop Interface**: Intuitive way to create nodes and connections
- **Visual Graph Creation**: Create and modify graph structures visually
- **Turtle Export**: Export your knowledge graph in .ttl format
- **Real-time Visualization**: See your knowledge graph take shape as you build it
- **Mermaid.js Integration**: Graph visualization using Mermaid.js
- **N3.js Integration**: RDF/Turtle parsing and serialization

## Project Structure

- `index.html`: Main application interface
- `styles.css`: All styling rules and visual components
- `script.js`: Application logic and event handlers

## Dependencies

- [N3.js](https://github.com/rdfjs/N3.js) (v1.17.3): RDF/Turtle parsing and serialization
- [Mermaid.js](https://mermaid.js.org/): Graph visualization

## Usage

1. **Define TBox**
   - Use the sidebar to create classes and properties
   - Define the structure of your knowledge domain

2. **Build ABox**
   - Drag elements from the sidebar onto the canvas
   - Create connections between nodes
   - Build your instance data visually

3. **Export Data**
   - Click "Download .ttl" to export your graph in Turtle format
   - Use the exported file in other RDF tools

## Features Details

### TBox Components
- Create and manage classes
- Define properties and relationships
- Organize your knowledge domain structure

### ABox Construction
- Drag-and-drop interface for instance creation
- Visual connection creation
- Real-time graph updates

### Data Export
- Export to Turtle (.ttl) format
- Compatible with standard RDF tools
- Preserves all graph relationships

## Technical Implementation

- Pure HTML5, CSS3, and JavaScript implementation
- No framework dependencies
- Modular code organization
- Event-driven architecture
- SVG-based connection visualization

## Browser Compatibility

Tested and working in modern browsers:
- Chrome
- Firefox
- Edge
- Safari

## License

Open source software
