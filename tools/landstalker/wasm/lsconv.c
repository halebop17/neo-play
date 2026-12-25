/* Sound conversion for the Neo Geo: resampling and ADPCM encoding. The same code runs natively (build.py) and in the browser (the ROM builder of neo-play), so both give the
 * same bytes: no libm results reach the samples except through a filter table rounded to float; build with -ffp-contract=off.
 *   resample   windowed sinc: flat to 0.95 of the new limit, 70 dB down from 1.02 on; x counts as silent outside
 *   encode     YM2610 ADPCM-A / B, two samples per byte. Keeps the K best ways at every sample instead of only the nearest value (a few dB less noise). Every piece starts with
 *              value 0 and the smallest step, as the chip does. Decoders as in the ymfm emulation. */
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#define K 10
#define PH 512
static double bessel(double x){ double s=1,t=1; for(int k=1;k<60;k++){ t*=(x/2/k)*(x/2/k); s+=t; } return s; }
/* out[0..n-1] = in[0..len-1] at n samples, times gain, rounded to 16 bit */
int resample(const double*in,int len,int n,double gain,int16_t*out){
  double r=(double)n/len; if(r>1) r=1; double fc=0.985*r, beta=6.76; int half=(int)ceil(62/r), T=2*half; float*h=malloc(sizeof(float)*(PH+1)*T); if(!h) return 0; double ib=bessel(beta);
  for(int p=0;p<=PH;p++){ double s=0; double row[T]; for(int j=0;j<T;j++){ double d=(double)p/PH-(j-half+1), q=d/half, a=M_PI*fc*d; row[j]=fabs(q)>=1?0:(d==0?1:sin(a)/a)*bessel(beta*sqrt(1-q*q))/ib; s+=row[j]; } for(int j=0;j<T;j++) h[p*T+j]=(float)(row[j]/s); }
  for(int i=0;i<n;i++){ int64_t a=(int64_t)i*len; int k0=(int)(a/n); double f=(double)(a%n)/n*PH; int p=(int)f; double w=f-p; const float*g=h+p*T,*g2=g+T; int k=k0-half+1, j0=k<0?-k:0, j1=k+T>len?len-k:T; const double*x=in+k; double s0=0,s1=0,t0=0,t1=0; int j=j0;
    for(;j+1<j1;j+=2){ s0+=x[j]*g[j]; s1+=x[j+1]*g[j+1]; t0+=x[j]*g2[j]; t1+=x[j+1]*g2[j+1]; } if(j<j1){ s0+=x[j]*g[j]; t0+=x[j]*g2[j]; }
    double a0=s0+s1,b0=t0+t1,y=(a0+(b0-a0)*w)*gain; y=y>32700?32700:y<-32700?-32700:y; out[i]=(int16_t)floor(y+0.5); }
  free(h); return 1; }
static const int sa[49]={16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552};
static const int ia[8]={-1,-1,-1,-1,2,5,7,9}, ib_[8]={57,57,57,57,77,102,128,153};
static inline int next(int B,int acc,int step,int c,int*st){ int d; if(B){ d=(2*(c&7)+1)*step/8; acc+=c&8?-d:d; if(acc>32767)acc=32767; if(acc<-32768)acc=-32768; step=step*ib_[c&7]/64; if(step<127)step=127; if(step>24576)step=24576; }
  else { d=(2*(c&7)+1)*sa[step]/8; acc+=c&8?-d:d; step+=ia[c&7]; if(step<0)step=0; if(step>48)step=48; } *st=step; return acc; }
typedef struct { int acc,step; double cost; uint8_t way; } S;
/* x: n samples; r: room for blocks of 256 bytes, silence at the end. Returns the bytes; *db = signal to noise ratio */
int encode(int B,const int16_t*in,int n,uint8_t*r,double*db){
  int N=(n+511)/512*512; uint8_t*h=malloc((size_t)N*K); if(!h) return 0; S a[K+1],b[K+1]; int m=1; double sc=B?1:16; a[0]=(S){0,B?127:0,0,0};
  for(int i=0;i<N;i++){ int g=0; double x=i<n?in[i]:0;
    for(int k=0;k<m;k++) for(int q=0;q<16;q++){ int ns,na=next(B,a[k].acc,a[k].step,q,&ns); if(!B&&(na>2047||na<-2048)) continue; double e=na*sc-x, c=a[k].cost+e*e; if(g==K&&c>=b[K-1].cost) continue;
      int j=0; while(j<g&&!(b[j].acc==na&&b[j].step==ns)) j++;
      if(j<g){ if(b[j].cost<=c) continue; } else if(g<K) j=g++; else j=K-1;
      while(j>0&&b[j-1].cost>c){ b[j]=b[j-1]; j--; } b[j]=(S){na,ns,c,(uint8_t)(k<<4|q)}; }
    double l=b[0].cost; for(int j=0;j<g;j++){ a[j]=b[j]; a[j].cost-=l; h[(size_t)i*K+j]=b[j].way; } m=g; }
  memset(r,0,N/2); int k=0; for(int i=N-1;i>=0;i--){ int w=h[(size_t)i*K+k]; r[i/2]|=(w&15)<<(i&1?0:4); k=w>>4; } free(h);
  double es=1,ss=1; int acc=0,st=B?127:0; for(int i=0;i<n;i++){ acc=next(B,acc,st,r[i/2]>>(i&1?0:4)&15,&st); double y=acc*sc; es+=(y-in[i])*(y-in[i]); ss+=(double)in[i]*in[i]; } *db=10*log10(ss/es); return N/2; }
