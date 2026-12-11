package br.com.borges.meustreaming;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.widget.*;
import com.google.android.gms.auth.api.identity.*;
import com.google.android.gms.common.api.Scope;
import androidx.media3.common.MediaItem;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import org.json.*;
import java.net.*;
import java.io.*;
import java.util.*;

public class MainActivity extends Activity {
 private LinearLayout root;
 private String token, next="", search="";
 private ExoPlayer player;
 private Runnable pending;
 private boolean loading;
 private String folderId="", status="Conecte sua conta Google e configure a pasta.";
 private void configureFolder(){EditText input=new EditText(this);input.setSingleLine(true);input.setHint("Link da pasta do Google Drive");input.setText(folderId);new android.app.AlertDialog.Builder(this).setTitle("Pasta de filmes").setView(input).setNegativeButton("Cancelar",null).setPositiveButton("Salvar",(d,w)->{String value=input.getText().toString().trim();java.util.regex.Matcher m=java.util.regex.Pattern.compile("/folders/([A-Za-z0-9_-]+)").matcher(value);if(m.find())value=m.group(1);if(!value.matches("[A-Za-z0-9_-]+")){toast("Link ou ID de pasta inválido");return;}if(loading){toast("Aguarde a atualização");return;}folderId=value;getPreferences(0).edit().putString("folder",value).apply();authorize(this::refresh);}).show();}
 private final ArrayList<JSONObject> videos=new ArrayList<>();
 @Override public void onCreate(Bundle b){super.onCreate(b);folderId=getPreferences(0).getString("folder","");catalog();}
 private void screen(String title){ScrollView s=new ScrollView(this);root=new LinearLayout(this);root.setOrientation(1);root.setPadding(24,32,24,24);root.setBackgroundColor(Color.rgb(17,20,31));s.setFillViewport(true);s.addView(root);setContentView(s);label(title,26);}
 private void label(String text,int size){TextView t=new TextView(this);t.setText(text);t.setTextColor(Color.WHITE);t.setTextSize(size);t.setPadding(8,12,8,12);root.addView(t);}
 private void button(String text,Runnable r){Button b=new Button(this);b.setText(text);root.addView(b);b.setOnClickListener(v->r.run());}
 private void toast(String s){runOnUiThread(()->Toast.makeText(this,s,Toast.LENGTH_LONG).show());}
 private void authorize(Runnable r){pending=r;AuthorizationRequest req=AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope("https://www.googleapis.com/auth/drive.readonly"))).build();Identity.getAuthorizationClient(this).authorize(req).addOnSuccessListener(a->{if(a.hasResolution()){try{startIntentSenderForResult(a.getPendingIntent().getIntentSender(),71,null,0,0,0);}catch(Exception e){toast(e.toString());}}else{token=a.getAccessToken();if(token!=null)r.run();else toast("Token não recebido");}}).addOnFailureListener(e->{status="Falha OAuth: "+e.getMessage();catalog();});}
 @Override protected void onActivityResult(int code,int status,Intent data){super.onActivityResult(code,status,data);if(code!=71)return;if(status!=RESULT_OK){this.status="Autorização cancelada. Conecte novamente.";catalog();return;}try{token=Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data).getAccessToken();if(token!=null&&pending!=null)pending.run();}catch(Exception e){toast(e.toString());}}
 private void refresh(){if(loading)return;videos.clear();next="";status="Buscando vídeos...";catalog();fetch();}
 private String enc(String s)throws Exception{return URLEncoder.encode(s,"UTF-8");}
 private void fetch(){if(loading)return;loading=true;String page=next;String access=token;String folder=folderId;new Thread(()->{HttpURLConnection c=null;try{String url="https://www.googleapis.com/drive/v3/files?fields="+enc("nextPageToken,files(id,name,mimeType)")+"&q="+enc("trashed = false and mimeType contains 'video/'"+(folder.isEmpty()?"":" and '"+folder+"' in parents"))+"&pageSize=100&orderBy=name"+(page.isEmpty()?"":"&pageToken="+enc(page));c=(HttpURLConnection)new URL(url).openConnection();c.setRequestProperty("Authorization","Bearer "+access);c.setConnectTimeout(15000);c.setReadTimeout(30000);if(c.getResponseCode()!=200)throw new IOException("Drive HTTP "+c.getResponseCode());ByteArrayOutputStream out=new ByteArrayOutputStream();try(InputStream in=c.getInputStream()){byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);}JSONObject json=new JSONObject(out.toString("UTF-8"));JSONArray arr=json.getJSONArray("files");ArrayList<JSONObject> batch=new ArrayList<>();for(int i=0;i<arr.length();i++)batch.add(arr.getJSONObject(i));runOnUiThread(()->{videos.addAll(batch);next=json.optString("nextPageToken","");loading=false;status=videos.isEmpty()?"Nenhum vídeo encontrado. Confira a conta e a pasta.":videos.size()+" vídeos encontrados";catalog();});}catch(Exception e){runOnUiThread(()->{loading=false;status="Falha ao consultar Drive: "+e.getMessage();catalog();});}finally{if(c!=null)c.disconnect();}}).start();}
 private void catalog(){screen("▶ Meu Streaming");label("Seus vídeos no Google Drive",16);button("Configurar pasta de filmes",this::configureFolder);label(folderId.isEmpty()?"Pasta: todo o Drive":"Pasta configurada",14);label(status,14);button("Conectar / atualizar Google Drive",()->authorize(this::refresh));EditText filter=new EditText(this);filter.setSingleLine();filter.setTextColor(Color.WHITE);filter.setHintTextColor(Color.LTGRAY);filter.setHint("Buscar título");filter.setText(search);root.addView(filter);button("Pesquisar",()->{search=filter.getText().toString();catalog();});for(JSONObject v:videos){String name=v.optString("name");if(name.toLowerCase(Locale.ROOT).contains(search.toLowerCase(Locale.ROOT)))button("▶ "+name,()->authorize(()->play(v.optString("id"),name)));}if(!next.isEmpty())button("Carregar mais",()->authorize(this::fetch));label("Adicione vídeos pelo Google Drive e atualize o catálogo.",14);}
 @androidx.annotation.OptIn(markerClass=androidx.media3.common.util.UnstableApi.class)
 private void play(String id,String name){release();screen(name);button("Voltar",()->{release();catalog();});PlayerView view=new PlayerView(this);root.addView(view,new LinearLayout.LayoutParams(-1,650));Map<String,String> headers=new HashMap<>();headers.put("Authorization","Bearer "+token);DefaultHttpDataSource.Factory http=new DefaultHttpDataSource.Factory().setDefaultRequestProperties(headers);player=new ExoPlayer.Builder(this).setMediaSourceFactory(new DefaultMediaSourceFactory(new DefaultDataSource.Factory(this,http))).build();view.setPlayer(player);player.setMediaItem(MediaItem.fromUri("https://www.googleapis.com/drive/v3/files/"+Uri.encode(id)+"?alt=media"));player.prepare();player.play();}
 private void release(){if(player!=null){player.release();player=null;}}
 @Override protected void onStop(){if(player!=null)player.pause();super.onStop();}
 @Override protected void onDestroy(){release();super.onDestroy();}
}