package local.stratalive;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import java.security.Principal;
import java.util.UUID;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {
  private final SecurityConfig security;
  WebSocketConfig(SecurityConfig security) { this.security=security; }
  @Override public void configureMessageBroker(MessageBrokerRegistry registry) {
    registry.enableSimpleBroker("/topic","/queue"); registry.setApplicationDestinationPrefixes("/app"); registry.setUserDestinationPrefix("/user");
  }
  @Override public void registerStompEndpoints(StompEndpointRegistry registry) { registry.addEndpoint("/ws").setAllowedOriginPatterns("*"); }
  @Override public void configureClientInboundChannel(ChannelRegistration registration) {
    registration.interceptors(new ChannelInterceptor() {
      @Override public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor a=MessageHeaderAccessor.getAccessor(message,StompHeaderAccessor.class);
        if(a==null) return message;
        if(a.getCommand()==StompCommand.CONNECT) {
          String auth=a.getFirstNativeHeader("Authorization");
          if(auth==null || !auth.startsWith("Bearer ")) throw new IllegalArgumentException("Token required");
          UUID id=security.activeUser(auth.substring(7));
          if(a.getSessionAttributes()!=null) a.getSessionAttributes().put("authToken",auth.substring(7));
          a.setUser(()->id.toString());
        } else if(a.getCommand()==StompCommand.SUBSCRIBE || a.getCommand()==StompCommand.SEND) {
          if(a.getUser()==null) throw new IllegalArgumentException("Login required");
          Object token=a.getSessionAttributes()==null?null:a.getSessionAttributes().get("authToken");
          if(!(token instanceof String value) || !security.activeUser(value).toString().equals(a.getUser().getName()))
            throw new IllegalArgumentException("Session expired");
          String d=a.getDestination();
          if(d==null || (a.getCommand()==StompCommand.SEND && !d.matches("/app/chat/[0-9a-f-]{36}")) ||
             (a.getCommand()==StompCommand.SUBSCRIBE && !d.matches("/topic/streams/[0-9a-f-]{36}/chat|/user/queue/notifications|/user/queue/errors")))
            throw new IllegalArgumentException("Destination forbidden");
        }
        return message;
      }
    });
  }
}
