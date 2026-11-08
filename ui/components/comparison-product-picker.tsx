"use client";
import { useState } from "react";
import Autocomplete from "@mui/material/Autocomplete";
import TextField from "@mui/material/TextField";
import Paper from "@mui/material/Paper";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Chip from "@mui/material/Chip";
import type { Product } from "@/lib/product-model";
import { money } from "@/lib/product-model";
import { ProductImage } from "./product-image";
import { UiIcon } from "./icons";

export function ComparisonProductPicker({index,product,choices,onChoose,disabled=false}:{index:number;product?:Product;choices:Product[];onChoose:(id:string)=>void;disabled?:boolean}) {
  const [editing,setEditing]=useState(false);
  function choose(item:Product) { onChoose(item.id); setEditing(false); }
  return <Paper component="section" variant="outlined" className={`compare-choice material-compare-choice ${product?"has-product":""}`} aria-label={`Escolher produto ${index+1}`}>
    <div className="compare-choice-heading"><span className="compare-slot-number">0{index+1}</span><div><h2>Produto {index+1}</h2><p>{product?"Pronto para comparar":"Encontre seu próximo candidato"}</p></div>{product&&<Button size="small" onClick={()=>setEditing(value=>!value)}>{editing?"Fechar":"Trocar"}</Button>}</div>
    {disabled?<div className="compare-await-first"><span className="compare-await-icon"><UiIcon name="compare"/></span><h3>Encontre uma alternativa</h3><p>Selecione o primeiro produto para descobrir opções da mesma categoria.</p><Chip variant="outlined" label="Aguardando o primeiro produto" size="small" /></div>:product&&!editing?<div className="compare-selected-product"><Chip label="Selecionado" color="primary" size="small" variant="outlined" /><ProductImage name={product.name} url={product.imageUrl} sizes="200px"/><span className="eyebrow">{product.brand}</span><h3>{product.name}</h3><strong>{product.price===null?"Preço indisponível":money(product.price)}</strong><small>{product.specCount ?? product.specs.length} especificações para comparar</small></div>:<div className="material-picker-body">
      <Autocomplete<Product> options={choices} value={null} getOptionLabel={item=>item.name} getOptionKey={item=>item.id} isOptionEqualToValue={(a,b)=>a.id===b.id} onChange={(_,item)=>{if(item)choose(item);}} noOptionsText="Nenhum produto encontrado" openText="Ver produtos" closeText="Fechar opções" clearText="Limpar busca" renderInput={params=><TextField {...params} label={`Buscar produto ${index+1}`} placeholder="Nome, marca ou modelo" />} renderOption={(props,item)=>{const {key,...optionProps}=props;return <li key={key} {...optionProps}><span className="picker-option-photo"><ProductImage name={item.name} url={item.imageUrl} sizes="48px" /></span><span className="picker-option-label">{item.name}<small>{item.price===null?"Preço indisponível":money(item.price)}</small></span></li>;}} />
      <div className="picker-suggestions-heading"><strong>Explore as opções</strong><span>{choices.length} produtos</span></div>
      <div className="compare-choice-results">{choices.slice(0,8).map(item=><ButtonBase key={item.id} className="compare-product-option" onClick={()=>choose(item)} aria-label={`Selecionar ${item.name} como produto ${index+1}`}><ProductImage name={item.name} url={item.imageUrl} sizes="64px"/><span><small>{item.brand}</small><strong>{item.name}</strong><b>{item.price===null?"Preço indisponível":money(item.price)}</b></span><UiIcon name="add"/></ButtonBase>)}</div>
    </div>}
  </Paper>;
}
