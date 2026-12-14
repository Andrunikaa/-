import "./globals.css"
export const metadata={title:'Навстречу · Пешком по Москве',description:'Два маршрута к одной точке. Встречайтесь в Москве и следите за временем в пути.',icons:{icon:'/favicon.svg'}}
export const viewport={width:'device-width',initialScale:1,themeColor:'#ffffff'}
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="ru"><head><link rel="stylesheet" href="/leaflet.css"/><meta name="referrer" content="strict-origin-when-cross-origin"/></head><body>{children}</body></html>
}