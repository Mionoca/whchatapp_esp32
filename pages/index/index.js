// index.js
const defaultAvatarUrl = 'https://mmbiz.qpic.cn/mmbiz/icTdbqWNOwNRna42FI242Lcia07jQodd2FJGIYQfG0LAJGFxM4FbnQP6yfMxBgJ0F3YRqJCJ1aPAK2dQagdusBZg/0'

Page({
  data:{

  },
  //云平台获取函数
  getinfor(){
    var that = this;
    wx.request({
      url: 'url',
      header:{
          "api-key":"自己的api_id"
      },
      method:'GET',
      success:function(e){
        
      }
    })
  },
  onShow(){

  }, 
  onLoad(){

  }
})
