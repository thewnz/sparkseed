import Zoom from 'react-medium-image-zoom';
import 'react-medium-image-zoom/dist/styles.css';
import './figure-zoom.css';

export function FigureZoom({ children }) {
  return <Zoom zoomMargin={32} a11yNameButtonZoom="放大图片"
    a11yNameButtonUnzoom="关闭放大预览" classDialog="figure-zoom-dialog">
    {children}
  </Zoom>;
}
