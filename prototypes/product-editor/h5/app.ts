import './styles/nutui.scss';
import './app.scss';
import '@/static/css/style.css';
import { installInlineRpxH5 } from '@/utils/inlineRpxH5';
import { useConfigStore } from '@/store/config';
installInlineRpxH5();
useConfigStore.setState({
  storageUrl: '/',
  showMarketprice: 1,
  showSelledCount: 1,
  productCommentEnabled: 0,
});
export default function App({ children }) {
  return children;
}
