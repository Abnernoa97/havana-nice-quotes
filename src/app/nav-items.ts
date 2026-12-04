import {
  LayoutDashboard,FileText,Palette,MessageCircle,Images,Film,Trash2,
} from 'lucide-react';
import type {NavItem} from './WorkspaceChrome';

/** One shared section registry for sidebar, bottom tabs and navigation. */
export const pages:NavItem[]=[
  {id:'home',label:'Inicio',icon:LayoutDashboard},
  {id:'quotes',label:'Cotizaciones',icon:FileText},
  {id:'editor',label:'Diseñador',icon:Palette},
  {id:'messages',label:'Mensajes',icon:MessageCircle},
  {id:'photos',label:'Fotos',icon:Images},
  {id:'converter',label:'Convertidor',icon:Film},
  {id:'trash',label:'Papelera',icon:Trash2},
];
